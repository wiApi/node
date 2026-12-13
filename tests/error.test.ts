import { describe, test, expect } from "bun:test"
import { WiError } from "../src/error.ts"

describe("WiError", () => {
  test("has correct name", () => {
    const err = new WiError("oops", 400)
    expect(err.name).toBe("WiError")
  })

  test("is instanceof Error", () => {
    expect(new WiError("bad", 400)).toBeInstanceOf(Error)
  })

  test("is instanceof WiError", () => {
    expect(new WiError("bad", 400)).toBeInstanceOf(WiError)
  })

  test("stores status", () => {
    expect(new WiError("bad", 429).status).toBe(429)
  })

  test("stores optional code", () => {
    expect(new WiError("bad", 400, "INVALID_PARAM").code).toBe("INVALID_PARAM")
  })

  test("code is undefined when not provided", () => {
    expect(new WiError("bad", 400).code).toBeUndefined()
  })

  test("message is accessible", () => {
    expect(new WiError("Not found", 404).message).toBe("Not found")
  })
})

describe("WiError.fromResponse", () => {
  test("extracts message from JSON body", async () => {
    const res = new Response(JSON.stringify({ message: "Bad input" }), {
      status: 400,
      headers: { "content-type": "application/json" },
    })
    const err = await WiError.fromResponse(res)
    expect(err.message).toBe("Bad input")
    expect(err.status).toBe(400)
  })

  test("extracts error field when message missing", async () => {
    const res = new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: { "content-type": "application/json" },
    })
    const err = await WiError.fromResponse(res)
    expect(err.message).toBe("Not found")
  })

  test("extracts code from JSON body", async () => {
    const res = new Response(JSON.stringify({ message: "Rate limited", code: "RATE_LIMIT" }), {
      status: 429,
      headers: { "content-type": "application/json" },
    })
    const err = await WiError.fromResponse(res)
    expect(err.code).toBe("RATE_LIMIT")
  })

  test("falls back to HTTP status text on non-JSON body", async () => {
    const res = new Response("Internal Server Error", { status: 500 })
    const err = await WiError.fromResponse(res)
    expect(err.status).toBe(500)
    expect(err.message).toContain("500")
  })

  test("handles empty body gracefully", async () => {
    const res = new Response(null, { status: 503 })
    const err = await WiError.fromResponse(res)
    expect(err.status).toBe(503)
  })
})

describe("WiError.fromResponse nested shape", () => {
  test("reads { error: { code, message } }", async () => {
    const res = new Response(
      JSON.stringify({ error: { code: "key_forbidden", message: "read-only", requiredScope: "messages:send" } }),
      { status: 403, headers: { "content-type": "application/json" } },
    )
    const err = await WiError.fromResponse(res)
    expect(err.message).toBe("read-only")
    expect(err.code).toBe("key_forbidden")
    expect(err.status).toBe(403)
  })
})

describe("WiError typed fields", () => {
  const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } })

  test("429 send_rate_exceeded reads retryAfterSeconds from the body", async () => {
    const err = await WiError.fromResponse(
      json(429, { error: { code: "send_rate_exceeded", message: "send budget spent", retryAfterSeconds: 12 } }, { "retry-after": "12" }),
    )
    expect(err.status).toBe(429)
    expect(err.code).toBe("send_rate_exceeded")
    expect(err.retryAfterSeconds).toBe(12)
    expect(err.isRateLimited).toBe(true)
  })

  test("429 rate_limited falls back to the Retry-After header", async () => {
    const err = await WiError.fromResponse(
      json(429, { error: { code: "rate_limited", message: "Too many requests, retry later" } }, { "retry-after": "23" }),
    )
    expect(err.code).toBe("rate_limited")
    expect(err.retryAfterSeconds).toBe(23)
  })

  test("Retry-After as an HTTP date becomes seconds", async () => {
    const at = new Date(Date.now() + 30_000).toUTCString()
    const err = await WiError.fromResponse(json(503, { error: { code: "service_unavailable", message: "x" } }, { "retry-after": at }))
    expect(err.retryAfterSeconds).toBeGreaterThanOrEqual(28)
    expect(err.retryAfterSeconds).toBeLessThanOrEqual(31)
  })

  test("no Retry-After: retryAfterSeconds is undefined", async () => {
    const err = await WiError.fromResponse(json(400, { error: { code: "invalid_input", message: "bad" } }))
    expect(err.retryAfterSeconds).toBeUndefined()
    expect(err.isRateLimited).toBe(false)
  })

  test("403 sending_frozen keeps extra fields in details", async () => {
    const err = await WiError.fromResponse(
      json(403, { error: { code: "sending_frozen", message: "frozen", frozenAt: "2026-12-12T10:00:00Z" } }),
    )
    expect(err.code).toBe("sending_frozen")
    expect(err.details).toEqual({ frozenAt: "2026-12-12T10:00:00Z" })
  })

  test("key_forbidden exposes requiredScope in details", async () => {
    const err = await WiError.fromResponse(
      json(403, { error: { code: "key_forbidden", message: "read-only", requiredScope: "messages:send" } }),
    )
    expect(err.details.requiredScope).toBe("messages:send")
  })

  test("422 media_failed keeps reason and status", async () => {
    const err = await WiError.fromResponse(
      json(422, { error: { code: "media_failed", message: "media download/decode failed", reason: "download_http_status", status: 404 } }),
    )
    expect(err.status).toBe(422)
    expect(err.details).toEqual({ reason: "download_http_status", status: 404 })
  })

  const codes: Array<[number, string]> = [
    [402, "payment_required"],
    [409, "logged_out"],
    [422, "interactive_not_delivered"],
    [422, "idempotency_conflict"],
    [400, "invalid_input"],
    [400, "invalid_jid"],
    [404, "not_on_whatsapp"],
    [403, "not_in_group"],
    [403, "group_admins_only"],
    [503, "upstream_error"],
    [503, "engine_unreachable"],
    [503, "not_connected"],
  ]
  for (const [status, code] of codes) {
    test(`${status} ${code} keeps status and code`, async () => {
      const err = await WiError.fromResponse(json(status, { error: { code, message: code } }))
      expect(err).toBeInstanceOf(WiError)
      expect(err.status).toBe(status)
      expect(err.code).toBe(code)
    })
  }

  test("the 0.2.0 constructor still works", () => {
    const err = new WiError("bad", 400, "invalid_input")
    expect(err.details).toEqual({})
    expect(err.retryAfterSeconds).toBeUndefined()
  })

  test("sends surface the 429 as a WiError with retryAfterSeconds", async () => {
    const { Wi } = await import("../src/index.ts")
    const { mockFetch } = await import("./helpers/mockFetch.ts")
    const { fetch } = mockFetch({
      status: 429,
      body: { error: { code: "send_rate_exceeded", message: "slow down" }, retryAfterSeconds: 7 },
      headers: { "retry-after": "7" },
    })
    const wi = new Wi({ apiKey: "k", baseUrl: "https://t.test", fetch })
    const err = await wi.session("s").sendText({ to: "5511", text: "hi" }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(WiError)
    expect((err as WiError).retryAfterSeconds).toBe(7)
  })
})
