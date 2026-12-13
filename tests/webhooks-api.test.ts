import { describe, test, expect } from "bun:test"
import { Wi } from "../src/index.ts"
import type { Webhook } from "../src/types.ts"
import { mockFetch } from "./helpers/mockFetch.ts"

const BASE = "https://test.wi.api.br"
const KEY = "test-api-key-123"

const HOOK: Webhook = {
  id: "8f1c0000-0000-4000-8000-000000000001",
  sessionId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  url: "https://example.com/webhook",
  hasSecret: true,
  events: ["message", "connected", "disconnected"],
  retryCount: 3,
  legacySignatures: false,
  active: true,
  status: "active",
}

function hooks(response: Parameters<typeof mockFetch>[0]) {
  const { fetch, requests } = mockFetch(response)
  const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
  return { webhooks: wi.session("my-instance").webhooks, requests }
}

describe("Webhooks", () => {
  test("list sends sessionId and returns the next cursor", async () => {
    const { webhooks, requests } = hooks({ body: [HOOK], headers: { "x-next-cursor": "c2" } })
    const res = await webhooks.list({ mine: true, limit: 50 })
    const url = new URL(requests[0]!.url)
    expect(requests[0]!.method).toBe("GET")
    expect(url.pathname).toBe("/webhooks")
    expect(Object.fromEntries(url.searchParams)).toEqual({ sessionId: "my-instance", mine: "true", limit: "50" })
    expect(res).toEqual({ webhooks: [HOOK], nextCursor: "c2" })
  })

  test("list on the last page has nextCursor null", async () => {
    const { webhooks, requests } = hooks({ body: [] })
    const res = await webhooks.list({ cursor: "c2" })
    expect(new URL(requests[0]!.url).searchParams.get("cursor")).toBe("c2")
    expect(res.nextCursor).toBeNull()
  })

  test("create posts the session and the options", async () => {
    const { webhooks, requests } = hooks({ body: { ...HOOK, secret: "s3cr3t" } })
    const res = await webhooks.create({
      url: "https://example.com/webhook",
      events: ["message", "receipt", "account.security"],
      headers: { authorization: "Bearer t" },
      retryCount: 5,
      label: "CRM",
      legacySignatures: false,
    })
    expect(requests[0]!.method).toBe("POST")
    expect(requests[0]!.url).toBe(`${BASE}/webhooks`)
    expect(requests[0]!.body).toEqual({
      sessionId: "my-instance",
      url: "https://example.com/webhook",
      events: ["message", "receipt", "account.security"],
      headers: { authorization: "Bearer t" },
      retryCount: 5,
      label: "CRM",
      legacySignatures: false,
      secret: expect.stringMatching(/^[0-9a-f]{64}$/),
    })
    expect(res.secret).toBe("s3cr3t")
  })

  test("create keeps a secret you pass and generates a fresh one otherwise", async () => {
    const { webhooks, requests } = hooks({ body: HOOK })
    await webhooks.create({ url: "https://example.com/a", secret: "mine" })
    await webhooks.create({ url: "https://example.com/b" })
    await webhooks.create({ url: "https://example.com/c" })
    const secrets = requests.map((r) => (r.body as { secret: string }).secret)
    expect(secrets[0]).toBe("mine")
    expect(secrets[1]).toMatch(/^[0-9a-f]{64}$/)
    expect(secrets[2]).not.toBe(secrets[1])
  })

  test("update sends PATCH /webhooks/:id", async () => {
    const { webhooks, requests } = hooks({ body: HOOK })
    await webhooks.update(HOOK.id, { active: true, label: null, legacySignatures: false })
    expect(requests[0]!.method).toBe("PATCH")
    expect(requests[0]!.url).toBe(`${BASE}/webhooks/${HOOK.id}`)
    expect(requests[0]!.body).toEqual({ active: true, label: null, legacySignatures: false })
  })

  test("delete sends DELETE /webhooks/:id", async () => {
    const { webhooks, requests } = hooks({ body: { deleted: true, id: HOOK.id } })
    const res = await webhooks.delete(HOOK.id)
    expect(requests[0]!.method).toBe("DELETE")
    expect(requests[0]!.url).toBe(`${BASE}/webhooks/${HOOK.id}`)
    expect(res.deleted).toBe(true)
  })

  test("deliveries filters by since (Date or string) and event", async () => {
    const delivery = { id: "dlv_1", event: "connected", status: "failed", statusCode: 500, attempts: 4, createdAt: "2026-11-16T16:00:01Z" }
    const { webhooks, requests } = hooks({ body: [delivery] })
    const res = await webhooks.deliveries(HOOK.id, { since: new Date("2026-11-16T16:00:00Z"), event: "connected" })
    const url = new URL(requests[0]!.url)
    expect(url.pathname).toBe(`/webhooks/${HOOK.id}/deliveries`)
    expect(url.searchParams.get("since")).toBe("2026-11-16T16:00:00.000Z")
    expect(url.searchParams.get("event")).toBe("connected")
    expect(res).toEqual([delivery])
  })

  test("replay posts to the delivery", async () => {
    const { webhooks, requests } = hooks({ body: { id: "dlv_1", replayed: true, statusCode: 200, error: null } })
    const res = await webhooks.replay(HOOK.id, "dlv_1")
    expect(requests[0]!.method).toBe("POST")
    expect(requests[0]!.url).toBe(`${BASE}/webhooks/${HOOK.id}/deliveries/dlv_1/replay`)
    expect(res.replayed).toBe(true)
  })
})
