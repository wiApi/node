# wi-api Node.js SDK

[![npm](https://img.shields.io/npm/v/wi-api?style=flat-square)](https://www.npmjs.com/package/wi-api)
[![npm bundle size](https://img.shields.io/bundlephobia/minzip/wi-api?style=flat-square)](https://bundlephobia.com/package/wi-api)
[![license](https://img.shields.io/npm/l/wi-api?style=flat-square)](LICENSE)

Node.js and TypeScript SDK for [wi-api](https://wi.api.br). Send and receive WhatsApp messages in a few lines of code.

Works on Node 18+, Bun, Deno, and Cloudflare Workers. No runtime dependencies.

## Install

```bash
npm install wi-api
```

```bash
bun add wi-api
```

```bash
pnpm add wi-api
```

## Quick start

```typescript
import { Wi } from "wi-api"

const wi = new Wi({ apiKey: process.env.WI_API_KEY! })

const msg = await wi.session("my-instance").sendText({
  to: "5511999999999",
  text: "Hello from wi-api",
})

console.log(msg.messageId)
```

## Sessions

```typescript
const session = wi.session("my-instance")

// Start the connection flow
await session.connect()

// Poll for QR code (base64 PNG)
const { qr } = await session.qr()

// Or pair by phone number
const { pairCode } = await session.pairPhone("5511999999999")

// Check status
const { connected, phone, canSend, canSendReason } = await session.status()

// Wait for the next change (long poll, 1-50 s) instead of polling every second
let { statusVersion } = await session.status()
const next = await session.status({ wait: 30, since: statusVersion })
if (next.changed) statusVersion = next.statusVersion

await session.pause()      // durable pause, no automatic reconnection
await session.resume()
await session.disconnect() // keeps session keys
await session.logout()     // removes session keys
```

## Sending messages

```typescript
// Text
await session.sendText({ to: "5511999999999", text: "Hello!" })

// Reply, mention the whole group, no link preview
await session.sendText({ to: "5511999999999", text: "Got it", replyTo: messageId })
await session.sendText({ to: "120363041524927604@g.us", text: "@all meeting at 2pm", mentionAll: true })
await session.sendText({ to: "5511999999999", text: "https://example.com", linkPreview: false })

// Image
await session.sendImage({ to: "5511999999999", url: "https://example.com/photo.jpg", caption: "Look" })

// Voice note
await session.sendAudio({ to: "5511999999999", url: "https://example.com/audio.ogg", ptt: true })

// Document
await session.sendDocument({ to: "5511999999999", url: "https://example.com/file.pdf", filename: "report.pdf" })

// Location
await session.sendLocation({ to: "5511999999999", latitude: -23.5505, longitude: -46.6333 })

// Poll
await session.sendPoll({ to: "5511999999999", question: "Best stack?", options: ["Bun", "Node", "Deno"] })

// Reaction
await session.react({ to: "5511999999999", messageId, emoji: "" })
```

`to` takes a phone number in any format or a JID: `@s.whatsapp.net` (contact), `@g.us` (group), `@lid` or `@newsletter` (channel). `quoted` still works but is deprecated: it is sent as `replyTo`.

```typescript
await session.editMessage({ to: "5511999999999", id: "3EB0...", text: "Fixed typo" })
await session.deleteMessage({ to: "5511999999999", id: "3EB0..." })
await session.sendVoice({ to: "5511999999999", text: "Seu pedido saiu para entrega" }) // text to speech
```

### Safe retries

Pass an `Idempotency-Key` to any send. Repeating it with the same key and body within 24 hours returns the first response without sending again, so a send that timed out can be retried without a duplicate.

```typescript
await session.sendText({ to: "5511999999999", text: "Order #4521 shipped" }, { idempotencyKey: "order-4521-shipped" })
```

### Buttons, CTA and lists

These use WhatsApp's unofficial interactive format: WhatsApp may refuse them depending on the account and the recipient's app, which throws `WiError` with `code: "interactive_not_delivered"` (retrying does not help). Taps come back as `message` events of type `button_response` / `list_response`.

```typescript
await session.sendButtons({
  to: "5511999999999",
  body: "Your order is ready",
  buttons: [{ id: "confirm", text: "Confirm" }, { id: "reschedule", text: "Reschedule" }],
})

await session.sendCta({
  to: "5511999999999",
  body: "Your ticket QB-0001 is ready",
  header: { image: "https://example.com/ticket.png" },
  buttons: [
    { type: "url", text: "Open ticket", url: "https://example.com/t/QB-0001" },
    { type: "copy", text: "Copy code", code: "QB-0001" },
    { type: "call", text: "Call us", phone: "5511999999999" },
  ],
})

await session.sendList({
  to: "5511999999999",
  title: "Catalog",
  body: "Pick a product",
  buttonText: "See products",
  sections: [{ title: "Shirts", rows: [{ id: "s1", title: "Basic", description: "R$ 49,90" }] }],
})
```

### Files without a public URL

Upload the bytes once and send by `mediaId`:

```typescript
const { mediaId } = await wi.media.upload(bytes, { filename: "report.pdf", mimeType: "application/pdf" })
await session.sendDocument({ to: "5511999999999", mediaId, filename: "report.pdf" })
```

`upload` reserves the upload, sends the bytes to the signed URL (the API key is not sent there) and confirms it. `wi.media.createUpload()` and `wi.media.complete()` are available for the steps on their own.

## Contacts

```typescript
const { isOnWhatsApp, jid } = await session.checkNumber("+55 11 99999-9999")
```

## Groups

```typescript
const { groups, total } = await session.groups.list({ query: "sales", fields: ["jid", "name"], limit: 20 })

const { group } = await session.groups.create({ name: "Project Alpha", participants: ["5511999999999"] })
const { participants: added } = await session.groups.addParticipants(group.jid, ["5511988887777"])
for (const p of added.filter((p) => !p.success)) console.log(p.jid, p.status) // 403 privacy, 409 already in
const { group: info } = await session.groups.info("120363012345678901@g.us")
const { participants } = await session.groups.participantsDetailed("120363012345678901@g.us")
const { link } = await session.groups.inviteLink("120363012345678901@g.us")

await session.groups.setName("120363012345678901@g.us", "Project Alpha 2027")
await session.groups.setAnnounce("120363012345678901@g.us", true) // only admins send
await session.groups.sendInvite({ groupJid: "120363012345678901@g.us", numbers: ["5511988887777"] })
await session.groups.leave("120363012345678901@g.us")
```

Also: `removeParticipants`, `promoteParticipants`, `demoteParticipants` (or `updateParticipants`), `revokeInviteLink`, `inviteInfo`, `join` (code or `{ link }`), `setTopic`, `setPhoto` (URL, base64 or `{ mediaId }`), `removePhoto`, `setLocked`, `setEphemeral`, `joinRequests`, `updateJoinRequests`, `setJoinApproval` and `setMemberAddMode`.

## Webhooks

wi-api signs every webhook with `x-wi-signature-v2: t=<unix seconds>,v1=<hex>` (HMAC-SHA256 of `<t>.<rawBody>`) and also sends `x-wi-delivery-id`, `x-wi-timestamp` and `x-wi-attempt`. `createWebhookHandler` rejects deliveries older than 5 minutes (`toleranceSeconds`) and deliveries without `x-wi-signature-v2`: the legacy body-only `x-wi-signature` has no timestamp, so a captured delivery could be replayed forever. Pass `allowLegacySignature: true` only if you receive from a proxy that strips the v2 header.

```typescript
import { createWebhookHandler } from "wi-api"

// Next.js App Router
export const POST = createWebhookHandler({
  secret: process.env.WI_WEBHOOK_SECRET!,
  async onMessage({ data }) {
    console.log(data.sender, data.text)
  },
  async onConnected({ data }) {
    console.log("connected:", data.phone)
  },
})
```

```typescript
// Hono / Elysia / any Web API runtime
const handler = createWebhookHandler({ secret: "...", onMessage: ... })
app.post("/webhook", (c) => handler(c.req.raw))
```

Verify manually:

```typescript
import { verifyWebhook, parseWebhookEvent } from "wi-api"

const valid = await verifyWebhook(rawBody, req.headers, secret, { toleranceSeconds: 300 })
if (!valid) return new Response(null, { status: 401 })

const event = parseWebhookEvent(rawBody)
```

`receipt` events carry `status` (`"delivered" | "read" | "played"`), `rawType` and `messageIds[]`; use `onReceipt`. `poll.vote` and `account.security` have `onPollVote` and `onAccountSecurity`; every other event reaches `onEvent`. `WEBHOOK_EVENTS` lists the event names.

### Managing webhooks

```typescript
const hook = await session.webhooks.create({
  url: "https://example.com/webhook",
  events: ["message", "receipt", "disconnected"],
  legacySignatures: false, // only x-wi-signature-v2
})
console.log(hook.secret) // only returned here

const { webhooks, nextCursor } = await session.webhooks.list()
await session.webhooks.update(hook.id, { active: false })

// Recover deliveries missed while your server was down
const failed = await session.webhooks.deliveries(hook.id, { since: new Date(Date.now() - 3_600_000) })
for (const d of failed.filter((d) => d.status === "failed")) {
  await session.webhooks.replay(hook.id, d.id)
}

await session.webhooks.delete(hook.id)
```

## Error handling

```typescript
import { WiError } from "wi-api"

try {
  await session.sendText({ to: "5511999999999", text: "Hello" })
} catch (err) {
  if (err instanceof WiError) {
    console.error(err.status, err.code, err.message)

    if (err.code === "send_rate_exceeded" || err.code === "rate_limited") {
      // 429: wait before repeating
      await new Promise((r) => setTimeout(r, (err.retryAfterSeconds ?? 60) * 1000))
    }
  }
}
```

`WiError` exposes `status`, `code` (branch on it, never on `message`), `retryAfterSeconds` (from the body or the `Retry-After` header) and `details` (other fields of the error body, such as `requiredScope` or `reason`). Common codes: `429 send_rate_exceeded` / `rate_limited`, `403 sending_frozen`, `402 payment_required`, `409 logged_out`, `404 not_on_whatsapp`, `403 not_in_group` / `group_admins_only`, `422 interactive_not_delivered` / `idempotency_conflict`, `400 invalid_input` / `invalid_jid`, and WhatsApp failures as `503` (`upstream_error`, `engine_unreachable`, `not_connected`). The `WiErrorCode` type lists them; see [Errors](https://docs.wi.api.br/api/errors/).

## Configuration

```typescript
const wi = new Wi({
  apiKey:  process.env.WI_API_KEY!,
  baseUrl: "https://endpoint.wi.api.br", // default
  timeout: 30_000,                        // ms, default 30s
})
```

## Resources

- [npm](https://www.npmjs.com/package/wi-api)
- [Dashboard](https://wi.api.br)
- [Docs](https://docs.wi.api.br)
- [Changelog](https://github.com/wiApi/node/releases)
