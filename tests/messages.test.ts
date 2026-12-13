import { describe, test, expect } from "bun:test"
import { Wi } from "../src/index.ts"
import { WiError } from "../src/error.ts"
import { mockFetch } from "./helpers/mockFetch.ts"

const BASE = "https://test.wi.api.br"
const KEY = "test-api-key-123"

function client(response?: { status?: number; body?: unknown; headers?: Record<string, string> }) {
  const { fetch, requests } = mockFetch(response ?? { body: { success: true, messageId: "msg_1" } })
  const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
  return { session: wi.session("my-instance"), requests }
}

// ─── Idempotency-Key ──────────────────────────────────────────────────────────

describe("Idempotency-Key", () => {
  const sends = [
    ["sendText", (s: ReturnType<typeof client>["session"], o: { idempotencyKey: string }) =>
      s.sendText({ to: "5511999999999", text: "hi" }, o)],
    ["sendImage", (s: ReturnType<typeof client>["session"], o: { idempotencyKey: string }) =>
      s.sendImage({ to: "5511999999999", url: "https://x.test/a.jpg" }, o)],
    ["sendDocument", (s: ReturnType<typeof client>["session"], o: { idempotencyKey: string }) =>
      s.sendDocument({ to: "5511999999999", mediaId: "med_1", filename: "a.pdf" }, o)],
    ["sendPoll", (s: ReturnType<typeof client>["session"], o: { idempotencyKey: string }) =>
      s.sendPoll({ to: "5511999999999", question: "?", options: ["a", "b"] }, o)],
    ["sendButtons", (s: ReturnType<typeof client>["session"], o: { idempotencyKey: string }) =>
      s.sendButtons({ to: "5511999999999", body: "b", buttons: [{ id: "1", text: "One" }] }, o)],
    ["sendCta", (s: ReturnType<typeof client>["session"], o: { idempotencyKey: string }) =>
      s.sendCta({ to: "5511999999999", body: "b", buttons: [{ type: "copy", text: "Copy", code: "X" }] }, o)],
    ["sendList", (s: ReturnType<typeof client>["session"], o: { idempotencyKey: string }) =>
      s.sendList({ to: "5511999999999", title: "t", body: "b", buttonText: "Open", sections: [] }, o)],
  ] as const

  for (const [name, call] of sends) {
    test(`${name} sends the idempotency-key header when given`, async () => {
      const { session, requests } = client()
      await call(session, { idempotencyKey: "order-4521" })
      expect(requests[0]!.headers["idempotency-key"]).toBe("order-4521")
    })
  }

  test("no header without the option", async () => {
    const { session, requests } = client()
    await session.sendText({ to: "5511999999999", text: "hi" })
    expect(requests[0]!.headers["idempotency-key"]).toBeUndefined()
  })
})

// ─── Text and media fields ────────────────────────────────────────────────────

describe("text and media fields", () => {
  test("sendText sends mentionAll, linkPreview and mentions to a group JID", async () => {
    const { session, requests } = client()
    await session.sendText({
      to: "120363041524927604@g.us",
      text: "@all meeting at 2pm",
      mentionAll: true,
      linkPreview: false,
      mentions: ["5511999999999@s.whatsapp.net"],
    })
    expect(requests[0]!.url).toBe(`${BASE}/sessions/my-instance/messages/send-text`)
    expect(requests[0]!.body).toEqual({
      to: "120363041524927604@g.us",
      text: "@all meeting at 2pm",
      mentionAll: true,
      linkPreview: false,
      mentions: ["5511999999999@s.whatsapp.net"],
    })
  })

  test("replyTo wins over the deprecated quoted", async () => {
    const { session, requests } = client()
    await session.sendText({ to: "5511", text: "hi", replyTo: "new", quoted: "old" })
    expect(requests[0]!.body).toEqual({ to: "5511", text: "hi", replyTo: "new" })
  })

  test("sendImage and sendVideo send quoted as replyTo", async () => {
    const { session, requests } = client()
    await session.sendImage({ to: "5511", url: "https://x.test/a.jpg", quoted: "q1" })
    await session.sendVideo({ to: "5511", url: "https://x.test/a.mp4", quoted: "q2" })
    expect(requests[0]!.body).toEqual({ to: "5511", url: "https://x.test/a.jpg", replyTo: "q1" })
    expect(requests[1]!.body).toEqual({ to: "5511", url: "https://x.test/a.mp4", replyTo: "q2" })
  })

  test("media sends accept mediaId instead of url", async () => {
    const { session, requests } = client()
    await session.sendVideo({ to: "5511", mediaId: "med_01", caption: "hi" })
    await session.sendAudio({ to: "5511", mediaId: "med_02", ptt: true })
    await session.sendSticker({ to: "5511", mediaId: "med_03", emojis: ["😀"] })
    expect(requests[0]!.body).toEqual({ to: "5511", mediaId: "med_01", caption: "hi" })
    expect(requests[1]!.body).toEqual({ to: "5511", mediaId: "med_02", ptt: true })
    expect(requests[2]!.body).toEqual({ to: "5511", mediaId: "med_03", emojis: ["😀"] })
  })

  test("@lid and @newsletter recipients go through unchanged", async () => {
    const { session, requests } = client()
    await session.sendText({ to: "148645110399203@lid", text: "a" })
    await session.sendText({ to: "120363000000000000@newsletter", text: "b" })
    expect((requests[0]!.body as { to: string }).to).toBe("148645110399203@lid")
    expect((requests[1]!.body as { to: string }).to).toBe("120363000000000000@newsletter")
  })
})

// ─── Interactive ──────────────────────────────────────────────────────────────

describe("interactive messages", () => {
  test("sendButtons posts to /chat/send/buttons with session_id", async () => {
    const { session, requests } = client({ body: { messageId: "3EB0", messageid: "3EB0" } })
    const params = {
      to: "5511998765432@s.whatsapp.net",
      body: "Your order is ready",
      footer: "Reply within 24h",
      buttons: [
        { id: "confirm", text: "Confirm" },
        { id: "cancel", text: "Cancel" },
      ],
    }
    const res = await session.sendButtons(params)
    expect(requests[0]!.method).toBe("POST")
    expect(requests[0]!.url).toBe(`${BASE}/chat/send/buttons?session_id=my-instance`)
    expect(requests[0]!.headers["x-instance"]).toBeUndefined()
    expect(requests[0]!.headers["x-api-key"]).toBe(KEY)
    expect(requests[0]!.body).toEqual(params)
    expect(res.messageId).toBe("3EB0")
    expect(res.id).toBe("3EB0")
  })

  test("sendCta sends url, copy and call buttons with an image header", async () => {
    const { session, requests } = client({ body: { messageId: "3EB1" } })
    const params = {
      to: "5511998765432",
      body: "Your ticket QB-0001 is ready",
      header: { image: "https://cdn.example.com/og.png" },
      buttons: [
        { type: "url" as const, text: "Open", url: "https://example.com/t/QB-0001" },
        { type: "copy" as const, text: "Copy code", code: "QB-0001" },
        { type: "call" as const, text: "Call us", phone: "5511998765432" },
      ],
      replyTo: "prev",
    }
    await session.sendCta(params)
    expect(requests[0]!.url).toBe(`${BASE}/chat/send/cta?session_id=my-instance`)
    expect(requests[0]!.headers["x-instance"]).toBeUndefined()
    expect(requests[0]!.body).toEqual(params)
  })

  test("sendCta accepts a document header with filename", async () => {
    const { session, requests } = client({ body: { messageId: "3EB2" } })
    await session.sendCta({
      to: "5511",
      body: "Invoice",
      header: { document: "https://x.test/a.pdf", filename: "invoice.pdf", mimetype: "application/pdf" },
      buttons: [{ type: "url", text: "Pay", url: "https://x.test/pay" }],
    })
    expect((requests[0]!.body as { header: unknown }).header).toEqual({
      document: "https://x.test/a.pdf",
      filename: "invoice.pdf",
      mimetype: "application/pdf",
    })
  })

  test("sendList posts sections to /chat/send/list", async () => {
    const { session, requests } = client({ body: { messageId: "3EB3" } })
    const params = {
      to: "5511",
      title: "Catalog",
      body: "Pick a product",
      buttonText: "See products",
      sections: [
        { title: "Shirts", rows: [{ id: "s1", title: "Basic", description: "R$ 49,90" }] },
      ],
    }
    await session.sendList(params)
    expect(requests[0]!.url).toBe(`${BASE}/chat/send/list?session_id=my-instance`)
    expect(requests[0]!.body).toEqual(params)
  })

  test("editMessage posts to /chat/send/edit with the idempotency key", async () => {
    const { session, requests } = client({ body: { success: true, messageId: "3EB9" } })
    const params = { to: "5511998765432", id: "3EB0", text: "Fixed typo", linkPreview: false }
    const res = await session.editMessage(params, { idempotencyKey: "edit-1" })
    expect(requests[0]!.url).toBe(`${BASE}/chat/send/edit?session_id=my-instance`)
    expect(requests[0]!.headers["idempotency-key"]).toBe("edit-1")
    expect(requests[0]!.body).toEqual(params)
    expect(res.messageId).toBe("3EB9")
  })

  test("deleteMessage posts to /chat/delete, also someone else's message as admin", async () => {
    const { session, requests } = client({ body: { success: true } })
    const params = { to: "120363000000000000@g.us", id: "3EB0", fromMe: false, participant: "5511@s.whatsapp.net" }
    const res = await session.deleteMessage(params)
    expect(requests[0]!.url).toBe(`${BASE}/chat/delete?session_id=my-instance`)
    expect(requests[0]!.body).toEqual(params)
    expect(res.success).toBe(true)
  })

  test("sendVoice posts text and voice to /sessions/{id}/messages/send-voice", async () => {
    const { session, requests } = client({ body: { success: true, messageId: "3EBV", id: "3EBV" } })
    const params = { to: "5511998765432", text: "Seu pedido saiu", voice: { provider: "openai" as const, voiceId: "alloy" } }
    const res = await session.sendVoice(params)
    expect(requests[0]!.url).toBe(`${BASE}/sessions/my-instance/messages/send-voice`)
    expect(requests[0]!.body).toEqual(params)
    expect(res.messageId).toBe("3EBV")
  })

  test("a refused interactive format throws WiError 422 interactive_not_delivered", async () => {
    const { session } = client({
      status: 422,
      body: { error: { code: "interactive_not_delivered", message: "cta refused (ack 479)" } },
    })
    try {
      await session.sendCta({ to: "5511", body: "b", buttons: [{ type: "copy", text: "c", code: "x" }] })
      throw new Error("expected throw")
    } catch (err) {
      expect(err).toBeInstanceOf(WiError)
      if (err instanceof WiError) {
        expect(err.status).toBe(422)
        expect(err.code).toBe("interactive_not_delivered")
      }
    }
  })

  test("a session name outside Latin-1 goes in the query, not a header", async () => {
    const { fetch, requests } = mockFetch({ body: { messageId: "m" } })
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    await wi.session("Vendas – SP 🛒").sendButtons({ to: "5511", body: "b", buttons: [{ id: "1", text: "1" }] })
    expect(new URL(requests[0]!.url).searchParams.get("session_id")).toBe("Vendas – SP 🛒")
    expect(requests[0]!.headers["x-instance"]).toBeUndefined()
  })
})

// ─── Contacts ─────────────────────────────────────────────────────────────────

describe("Session.checkNumber", () => {
  test("posts the phone to /user/check with session_id", async () => {
    const { session, requests } = client({
      body: { isOnWhatsApp: true, jid: "5511999999999@s.whatsapp.net", phone: "5511999999999" },
    })
    const res = await session.checkNumber("+55 11 99999-9999")
    expect(requests[0]!.url).toBe(`${BASE}/user/check?session_id=my-instance`)
    expect(requests[0]!.headers["x-instance"]).toBeUndefined()
    expect(requests[0]!.body).toEqual({ phone: "+55 11 99999-9999" })
    expect(res.isOnWhatsApp).toBe(true)
    expect(res.jid).toBe("5511999999999@s.whatsapp.net")
  })

  test("a number without WhatsApp is isOnWhatsApp: false, not an error", async () => {
    const { session } = client({ body: { isOnWhatsApp: false, phone: "5511000000000" } })
    expect((await session.checkNumber("5511000000000")).isOnWhatsApp).toBe(false)
  })
})
