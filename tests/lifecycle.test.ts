import { describe, test, expect } from "bun:test"
import { Wi } from "../src/index.ts"
import type { SessionStatus } from "../src/types.ts"
import { mockFetch } from "./helpers/mockFetch.ts"

const BASE = "https://test.wi.api.br"
const KEY = "test-api-key-123"

const STATUS: SessionStatus = {
  connected: true,
  phone: "5511999999999",
  pushName: "Store",
  status: "connected",
  paused: false,
  canSend: true,
  canSendReason: null,
  statusVersion: 12,
  changed: false,
  account: { type: "business", platform: "smba" },
  lastPairing: { method: "qr", result: "success", at: "2026-12-01T10:00:00Z" },
  lastDisconnect: { reason: "transient", at: "2026-12-01T09:00:00Z" },
}

describe("Session.status", () => {
  test("returns the full status", async () => {
    const { fetch, requests } = mockFetch({ body: STATUS })
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    const res = await wi.session("s").status()
    expect(requests[0]!.url).toBe(`${BASE}/sessions/s/status`)
    expect(res).toEqual(STATUS)
  })

  test("long poll sends wait and since", async () => {
    const { fetch, requests } = mockFetch({ body: { ...STATUS, statusVersion: 13, changed: true } })
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    const res = await wi.session("s").status({ wait: 30, since: 12 })
    expect(requests[0]!.url).toBe(`${BASE}/sessions/s/status?wait=30&since=12`)
    expect(res.changed).toBe(true)
  })

  test("long poll raises the timeout to cover the wait", async () => {
    let signal: AbortSignal | undefined
    const fetchFn = async (_: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal ?? undefined
      // Respond after the client timeout (20 ms): only a raised timeout survives.
      await new Promise((r) => setTimeout(r, 40))
      if (signal?.aborted) throw new DOMException("aborted", "AbortError")
      return new Response(JSON.stringify(STATUS), { headers: { "content-type": "application/json" } })
    }
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, timeout: 20, fetch: fetchFn })
    await expect(wi.session("s").status({ wait: 1 })).resolves.toEqual(STATUS)
    await expect(wi.session("s").status()).rejects.toThrow()
  })

  test("canSendReason tells why sends are blocked", async () => {
    const { fetch } = mockFetch({ body: { ...STATUS, canSend: false, canSendReason: "sending_frozen" } })
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    const res = await wi.session("s").status()
    expect(res.canSend).toBe(false)
    expect(res.canSendReason).toBe("sending_frozen")
  })
})

describe("lifecycle responses", () => {
  test("connect returns the first qr", async () => {
    const { fetch } = mockFetch({ body: { success: true, qr: "2@abc" } })
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    expect(await wi.session("s").connect()).toEqual({ success: true, qr: "2@abc" })
  })

  test("qr returns qrImage and the connection state", async () => {
    const body = { qr: "2@abc", qrImage: "data:image/png;base64,xyz", status: "connecting", connected: false }
    const { fetch } = mockFetch({ body })
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    expect(await wi.session("s").qr()).toEqual(body)
  })

  test("pause and resume post to their routes", async () => {
    const { fetch, requests } = mockFetch([
      { body: { success: true, paused: true } },
      { body: { success: true, paused: false } },
    ])
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    expect((await wi.session("s").pause()).paused).toBe(true)
    expect((await wi.session("s").resume()).paused).toBe(false)
    expect(requests.map((r) => [r.method, r.url])).toEqual([
      ["POST", `${BASE}/sessions/s/pause`],
      ["POST", `${BASE}/sessions/s/resume`],
    ])
  })

  test("an empty 2xx body resolves instead of failing to parse", async () => {
    const { fetch } = mockFetch({ status: 200 })
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    await expect(wi.session("s").disconnect()).resolves.toBeUndefined()
  })

  test("the session id is encoded in the path", async () => {
    const { fetch, requests } = mockFetch({ body: STATUS })
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    await wi.session("loja/centro").status()
    expect(requests[0]!.url).toBe(`${BASE}/sessions/loja%2Fcentro/status`)
  })
})
