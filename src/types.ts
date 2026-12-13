// ─── Auth & Config ────────────────────────────────────────────────────────────

export interface WiConfig {
  /** API key from wi.api.br dashboard */
  apiKey: string
  /** Override base URL. Default: https://endpoint.wi.api.br */
  baseUrl?: string
  /** Request timeout in milliseconds. Default: 30_000 */
  timeout?: number
  /**
   * Custom fetch implementation. Defaults to globalThis.fetch.
   * Inject a mock in tests to intercept outgoing requests.
   */
  fetch?: typeof globalThis.fetch
}

/** Per-call options of the send methods. */
export interface SendOptions {
  /**
   * `Idempotency-Key` header (up to 255 characters). Repeating a send with the
   * same key and the same body within 24 hours returns the first response
   * without sending again, so a send that timed out can be retried safely.
   * The same key with another body fails with `422 idempotency_conflict`.
   */
  idempotencyKey?: string
}

/**
 * Recipient of a send: a phone number with country code in any format
 * (`5511999999999`, `+55 11 99999-9999`) or a JID: `@s.whatsapp.net`
 * (contact), `@g.us` (group), `@lid` or `@newsletter` (channel).
 */
export type Recipient = string

// ─── Session ──────────────────────────────────────────────────────────────────

/** Connection state of a session. Open to values a newer server may add. */
export type SessionConnectionStatus =
  | "created"
  | "connecting"
  | "connected"
  | "disconnected"
  | "logged_out"
  | "paused"
  | (string & {})

/** Which WhatsApp app the number uses, as reported by the phone at pairing. */
export interface SessionAccount {
  /** `business` (WhatsApp Business), `personal` or `unknown` (not reported yet). Decide by this field. */
  type: "business" | "personal" | "unknown" | (string & {})
  /** Raw platform name (`smba`, `smbi`, `android`, `iphone`...). `null` until reported. */
  platform: string | null
}

/** How the last pairing attempt (QR or code) ended. */
export interface LastPairing {
  method: PairingMethod | (string & {})
  result: "success" | "failed" | (string & {})
  /** Only with `result: "failed"`. */
  reason?: PairingFailedReason | (string & {})
  /** ISO 8601. */
  at: string
}

/** Last time the session went offline, as returned by `GET /sessions/{id}/status`. */
export interface SessionLastDisconnect {
  reason: DisconnectReason | (string & {})
  at: string
  /** Failure code of the drop (e.g. `401`, `403`, `406`), the same `code` as the `disconnected` webhook. */
  code?: number
  /** The same `detail` as the `disconnected` webhook; `"local"` marks a logout you asked for. */
  detail?: string
  /** Only on `temporary_ban`: seconds until the engine reconnects by itself. */
  retryAfterSeconds?: number
}

/**
 * Response of `GET /sessions/{id}/status`. Older fields (`connected`, `phone`)
 * keep their meaning.
 */
export interface SessionStatus {
  connected: boolean
  phone?: string
  pushName?: string
  status: SessionConnectionStatus
  paused: boolean
  /**
   * `true` when a send now has a chance to go out: connected, not paused, not
   * `logged_out` and no restriction on the account. It does not guarantee delivery.
   */
  canSend: boolean
  /**
   * Why `canSend` is `false` when it is the organization or the session that
   * blocks sends: `payment_required` (`402`) or `sending_frozen` (`403`). `null` otherwise.
   */
  canSendReason?: "payment_required" | "sending_frozen" | (string & {}) | null
  /** Grows by 1 on every status change. Pass it as `since` to wait for the next change. */
  statusVersion: number
  /** `true` when `statusVersion` passed `since`, or `status` changed while waiting. */
  changed: boolean
  account?: SessionAccount
  lastPairing?: LastPairing | null
  lastDisconnect?: SessionLastDisconnect | null
}

/** Options of {@link Session.status}: long poll with `wait` and `since`. */
export interface SessionStatusOptions {
  /**
   * Seconds (1 to 50) to wait for a change before answering. The request
   * timeout is raised to cover the wait.
   */
  wait?: number
  /** Last `statusVersion` you know. Answers right away when the session has a newer one. */
  since?: number
}

export interface QRCode {
  /** Pairing string; empty before `connect` and after pairing. */
  qr?: string
  /** PNG as a data URI. */
  qrImage?: string
  /** Connection state at the moment of the QR. */
  status?: SessionConnectionStatus
  /** `true` with an empty `qr`: the number is already paired. */
  connected?: boolean
  phone?: string
}

export interface PairPhoneResult {
  success?: boolean
  /** 8-character code to type on the phone. */
  pairCode?: string
  /** Same value as `pairCode`. */
  code?: string
}

export interface ConnectResult {
  success: boolean
  /** Only when a QR was generated (the number is not paired yet). */
  qr?: string
}

export interface PauseResult {
  success: boolean
  paused: true
}

export interface ResumeResult {
  success: boolean
  paused: false
  /** Only when the number needs pairing. */
  qr?: string
}

// ─── Messages ─────────────────────────────────────────────────────────────────

export interface MessageResponse {
  messageId: string
  id: string
  success?: boolean
  /** `true` when this is the stored answer of an earlier send with the same `idempotencyKey`: nothing was sent again. */
  replayed?: boolean
}

/** Fields shared by the sends that can reply to a message and mention people. */
interface ReplyFields {
  /** ID of the message being replied to. */
  replyTo?: string
  /** JIDs to mention. */
  mentions?: string[]
  /** `true` mentions the whole group (@all). Groups only; ignored elsewhere. */
  mentionAll?: boolean
}

export interface SendTextParams extends ReplyFields {
  /** Phone number or JID (`@s.whatsapp.net`, `@g.us`, `@lid`, `@newsletter`). */
  to: Recipient
  text: string
  /**
   * JIDs to mention. When omitted, each `@<phone>` written in the text becomes
   * a mention in groups.
   */
  mentions?: string[]
  /** `false` disables the preview card of the first link. */
  linkPreview?: boolean
  /**
   * Message ID to quote.
   * @deprecated Use `replyTo`. The SDK sends this value as `replyTo`.
   */
  quoted?: string
}

/**
 * Media sends take exactly one source: `url` (public URL or base64 data URI)
 * or `mediaId` (a file uploaded with `wi.media.upload`).
 */
interface MediaSource {
  /** Publicly accessible URL or base64 data URI. Send `url` or `mediaId`, never both. */
  url?: string
  /** ID of a file uploaded with `POST /media/uploads` (`wi.media.upload`), instead of `url`. */
  mediaId?: string
}

export interface SendImageParams extends ReplyFields, MediaSource {
  to: Recipient
  caption?: string
  /**
   * Message ID to quote.
   * @deprecated Use `replyTo`. The SDK sends this value as `replyTo`.
   */
  quoted?: string
}

export interface SendAudioParams extends MediaSource {
  to: Recipient
  /** Send as voice note (push-to-talk). Default: false */
  ptt?: boolean
  replyTo?: string
}

export interface SendVideoParams extends ReplyFields, MediaSource {
  to: Recipient
  caption?: string
  /**
   * Message ID to quote.
   * @deprecated Use `replyTo`. The SDK sends this value as `replyTo`.
   */
  quoted?: string
}

export interface SendDocumentParams extends ReplyFields, MediaSource {
  to: Recipient
  /** File name shown to the recipient; the right extension is added when missing. */
  filename?: string
  caption?: string
  /** Only used when the type cannot be detected from the content. */
  mimetype?: string
}

export interface SendLocationParams {
  to: Recipient
  latitude: number
  longitude: number
  title?: string
  address?: string
}

export interface SendContactParams {
  to: Recipient
  contactName: string
  contactNumber: string
}

export interface SendStickerParams extends MediaSource {
  to: Recipient
  /** Up to 3 emojis, used by the recipient's sticker search. */
  emojis?: string[]
  /** Accessibility text read by screen readers (up to 125 characters). */
  accessibilityLabel?: string
  /** Pack name shown when the sticker is opened. */
  packName?: string
  /** Publisher shown when the sticker is opened. */
  publisher?: string
  /** URL or base64 of a sound: the sticker plays it on the recipient's side (max 30 s). */
  audio?: string
  replyTo?: string
}

export interface SendPollParams {
  to: Recipient
  question: string
  /** At least 2 options. */
  options: string[]
  /** `true` allows choosing all options (becomes `maxAnswers`). */
  multipleAnswers?: boolean
  /** Max answers per person (default 1). */
  maxAnswers?: number
  /** When the poll closes (Unix seconds, in the future). */
  endTime?: number
  /** `true` hides who voted for each option. */
  hideParticipantName?: boolean
  /** `true` lets members add options. */
  allowAddOption?: boolean
  /** `poll` (default) or `quiz`. A quiz takes a single answer and requires `correctAnswer`. */
  pollType?: "poll" | "quiz"
  /** Index (from 0) of the right option in `options`. Only with `pollType: "quiz"`. */
  correctAnswer?: number
}

export interface SendReactionParams {
  to: Recipient
  messageId: string
  /** Emoji or empty string to remove reaction */
  emoji: string
}

export interface SendLinkParams {
  to: Recipient
  url: string
  title?: string
  description?: string
  thumbnail?: string
}

// ─── Interactive messages ─────────────────────────────────────────────────────
// Unofficial WhatsApp formats: WhatsApp may refuse them depending on the account
// and the recipient's app (`422 interactive_not_delivered`; retrying does not help).

export interface ReplyButton {
  /** Your ID for the button; comes back in the `button_response` message. */
  id: string
  /** Text shown on the button. */
  text: string
}

export interface SendButtonsParams {
  to: Recipient
  /** Main text. */
  body: string
  footer?: string
  /** Up to 3 quick-reply buttons. */
  buttons: ReplyButton[]
  /** ID of the message being replied to. */
  replyTo?: string
}

export type CtaButton =
  | {
      type: "url"
      text: string
      /** Absolute `http` or `https` URL. */
      url: string
    }
  | {
      type: "copy"
      text: string
      /** Text copied when the button is tapped (Pix code, coupon, ticket). */
      code: string
    }
  | {
      type: "call"
      text: string
      /** Phone with 7 to 15 digits, `+` optional. */
      phone: string
    }

/** Media above the text of a CTA message: exactly one of `image`, `video` or `document`. */
export type CtaHeader =
  | { image: string }
  | { video: string }
  | {
      document: string
      filename?: string
      mimetype?: string
    }

export interface SendCtaParams {
  to: Recipient
  body: string
  footer?: string
  header?: CtaHeader
  /** 1 to 3 buttons: open a link, copy a code or call a number. */
  buttons: CtaButton[]
  replyTo?: string
}

export interface ListRow {
  /** Your ID for the row; comes back in the `list_response` message. */
  id: string
  title: string
  description?: string
}

export interface ListSection {
  title: string
  rows: ListRow[]
}

export interface SendListParams {
  to: Recipient
  title: string
  body: string
  footer?: string
  /** Text of the button that opens the list. */
  buttonText: string
  sections: ListSection[]
  /** ID of the message being replied to. */
  replyTo?: string
}

export interface SendVoiceParams {
  to: Recipient
  /** Text to speak, up to 4000 characters. */
  text: string
  /** Voice to use; without it, the session's voice (or the account default). */
  voice?: { provider?: "elevenlabs" | "openai" | (string & {}); voiceId?: string }
  /** ID of the message being replied to. */
  replyTo?: string
}

export interface EditMessageParams {
  /** Chat of the message (number or JID). */
  to: Recipient
  /** ID of the message to edit; only messages this session sent. */
  id: string
  /** New text. */
  text: string
  /** JIDs to mention; when omitted, each `@<phone>` in the text becomes a mention. */
  mentions?: string[]
  /** `false` disables the preview card of the first link. */
  linkPreview?: boolean
}

export interface DeleteMessageParams {
  /** Chat of the message (number or JID). */
  to: Recipient
  /** ID of the message to delete for everyone. */
  id: string
  /** `false` to delete someone else's message as a group admin. Default `true`. */
  fromMe?: boolean
  /** Author of the message, when deleting someone else's message in a group. */
  participant?: string
}

// ─── Chat ─────────────────────────────────────────────────────────────────────

export interface MarkReadParams {
  chatId: string
  lastMessageId?: string
}

export interface PresenceParams {
  chatId: string
  /** "composing" | "recording" | "paused" */
  presence: "composing" | "recording" | "paused"
}

// ─── Contacts ─────────────────────────────────────────────────────────────────

/** Response of `POST /user/check`. */
export interface CheckNumberResult {
  isOnWhatsApp: boolean
  /** Phone JID under which the account is registered. */
  jid?: string
  phone?: string
}

// ─── Groups ───────────────────────────────────────────────────────────────────

export interface ListGroupsParams {
  /** Search by name (or number, 4+ digits); results come with `score`. Default `limit` 20 with `query`. */
  query?: string
  /** Fields of each item, e.g. `["jid", "name"]`. Turns on server pagination (max 200 per page). */
  fields?: string[]
  /** `true` includes the member list of each group; `false` only the count. */
  participants?: boolean
  limit?: number
  offset?: number
}

/**
 * One group of `GET /sessions/{id}/groups`. Every field is optional because
 * `fields` picks which ones come back.
 */
export interface GroupSummary {
  jid?: string
  name?: string
  topic?: string
  /** Member count. */
  participants?: number
  /** Members, only with `participants: true`. */
  participantList?: GroupParticipant[]
  announce?: boolean
  locked?: boolean
  memberAddMode?: "admin_add" | "all_member_add" | (string & {})
  joinApprovalRequired?: boolean
  /** Search relevance (0 to 1), only with `query`. */
  score?: number
  [key: string]: unknown
}

export interface ListGroupsResult {
  groups: GroupSummary[]
  /** `X-Total-Count`: total before pagination. Only with `query`, `fields`, `limit` or `offset`. */
  total: number | null
}

export interface GroupParticipant {
  /** Main address; may be `@lid`. */
  jid: string
  /** `@lid` form, when known. */
  lid?: string
  /** Phone JID, when known. */
  pn?: string
  isAdmin: boolean
  isSuperAdmin: boolean
}

export interface GroupInfo {
  jid: string
  name: string
  topic?: string
  /** Member count. */
  participants: number
  /** Only admins send messages. */
  announce: boolean
  /** Only admins edit name, topic and photo. */
  locked: boolean
  memberAddMode?: "admin_add" | "all_member_add" | (string & {})
  joinApprovalRequired?: boolean
  owner?: string
  created?: string
  admins?: string[]
  /** Role of the session in the group. */
  me?: { jid: string; isAdmin: boolean; isSuperAdmin: boolean }
  pictureUrl?: string
  participantList?: GroupParticipant[]
  [key: string]: unknown
}

export interface GroupInfoResult {
  success: boolean
  group: GroupInfo
}

export interface CreateGroupParams {
  name: string
  /** Phone numbers (international format) or JIDs. */
  participants: string[]
  /** Group description, set right after the group is created. */
  description?: string
}

export interface CreateGroupResult {
  success: boolean
  group: GroupInfo
}

export type ParticipantAction = "add" | "remove" | "promote" | "demote"

export interface UpdateParticipantsParams {
  groupJid: string
  /** Phone numbers or JIDs. One that cannot be resolved fails the whole request. */
  participants: string[]
  action: ParticipantAction
}

/** Outcome for one member of `updateParticipants`. */
export interface ParticipantResult {
  jid: string
  /** Phone JID, when known. */
  pn?: string
  success: boolean
  /** WhatsApp's code when it failed: `403` privacy or not allowed, `404` not on WhatsApp, `409` already a member. */
  status?: number
}

export interface UpdateParticipantsResult {
  /** `true` only when every member was applied; check `participants` for each one. */
  success: boolean
  participants: ParticipantResult[]
}

/** Invite to look up or join: the code, the full link, or an invite that arrived as a message. */
export type GroupInviteRef =
  | string
  | { link: string }
  | {
      groupJid: string
      /** Who sent the invite message. */
      inviterJid: string
      inviteCode: string
      /** Unix seconds of the invite's expiry. */
      expiration?: number
    }

export interface GroupInviteInfoResult {
  success: boolean
  group: GroupInfo
}

export type GroupRole = "participant" | "admin" | "superadmin" | (string & {})

export interface DetailedParticipant {
  jid: string
  role: GroupRole
  /** Phone JID, when the server knows it. */
  phoneNumber?: string
  lid?: string
}

export interface DetailedParticipantsResult {
  groupJid: string
  participants: DetailedParticipant[]
}

export interface InviteLinkResult {
  success?: boolean
  link: string
}

export interface JoinGroupResult {
  success: boolean
  groupJid: string
  jid?: string
}

export interface SendGroupInviteParams {
  groupJid: string
  /** Numbers or JIDs that receive the invite. */
  numbers: string[]
  /** Caption shown on the invite card. */
  description?: string
}

export interface SendGroupInviteResult {
  sent: string[]
  /** Absent when every number got the invite. */
  failed?: string[]
}

export interface GroupJoinRequest {
  jid: string
  requestedAt: string
}

export interface UpdateJoinRequestsParams {
  groupJid: string
  jids: string[]
  action: "approve" | "reject"
}

export interface UpdatedParticipant {
  jid: string
  role?: GroupRole
  phoneNumber?: string
  lid?: string
}

/** Disappearing messages: 24 h, 7 days, 90 days, or `0` to turn off. */
export type GroupEphemeralExpiration = 0 | 86_400 | 604_800 | 7_776_000

/** Generic engine response of the group setting routes. */
export interface GroupOperationResult {
  success?: boolean
  [key: string]: unknown
}

// ─── Webhook management ───────────────────────────────────────────────────────

export interface Webhook {
  id: string
  sessionId: string
  url: string
  /**
   * Only in the response of `create` (and of `update` when it sets one).
   * Store it: later responses carry only `hasSecret`.
   */
  secret?: string
  hasSecret: boolean
  /** First 8 hex characters of the SHA-256 of the secret. */
  secretFingerprint?: string | null
  label?: string | null
  createdByKeyId?: string | null
  events: string[]
  retryCount: number
  /** `true`: deliveries also carry the legacy body-only signatures. */
  legacySignatures?: boolean
  active: boolean
  status?: "active" | "inactive" | "failed" | "paused" | (string & {})
  pausedReason?: string | null
  pausedAt?: string | null
  lastTriggeredAt?: string | null
  lastSuccessAt?: string | null
  lastFailureAt?: string | null
  consecutiveFailures?: number
  lastError?: string | null
  createdAt?: string
  updatedAt?: string
}

/**
 * Names accepted in `events` when creating or updating a webhook: the event
 * catalog (`WEBHOOK_EVENTS`). Any other name is `400 invalid_events`. Empty or
 * omitted means the server default.
 */
export type WebhookSubscription = KnownWebhookEventType | (string & {})

export interface CreateWebhookParams {
  url: string
  /**
   * Key that signs each delivery. When omitted, the SDK generates a random
   * 256-bit secret and returns it in `secret` of the result: a webhook without
   * a secret is delivered unsigned and `verifyWebhook` rejects it.
   */
  secret?: string
  /** Without `events` the server subscribes `message`, `connected` and `disconnected`. */
  events?: WebhookSubscription[]
  /** Extra headers sent on each delivery. */
  headers?: Record<string, string>
  /** Retries after the first failure, 0 to 10 (default 3). */
  retryCount?: number
  /** Free name, up to 100 characters. */
  label?: string
  /** `false` sends only `x-wi-signature-v2`. */
  legacySignatures?: boolean
}

export interface UpdateWebhookParams {
  url?: string
  secret?: string
  events?: WebhookSubscription[]
  headers?: Record<string, string>
  /** `false` pauses deliveries without deleting; `true` reactivates a paused webhook. */
  active?: boolean
  retryCount?: number
  /** `null` clears the label. */
  label?: string | null
  legacySignatures?: boolean
}

export interface ListWebhooksParams {
  /** Only the webhooks created by this key. */
  mine?: boolean
  /** Items per page (1 to 500, default 200). */
  limit?: number
  /** `nextCursor` of the previous page. */
  cursor?: string
}

export interface ListWebhooksResult {
  webhooks: Webhook[]
  /** Cursor of the next page (`X-Next-Cursor`); `null` on the last page. */
  nextCursor: string | null
}

export interface DeleteWebhookResult {
  deleted: boolean
  id: string
}

export interface WebhookDelivery {
  /** Same value as the `x-wi-delivery-id` header of the delivery. */
  id: string
  event: string
  status: "delivered" | "failed" | (string & {})
  statusCode?: number | null
  attempts: number
  error?: string | null
  createdAt: string
}

export interface ListDeliveriesParams {
  /** Only deliveries created from this instant (ISO 8601 string or `Date`). */
  since?: string | Date
  /** Only deliveries of this event. */
  event?: string
}

export interface ReplayDeliveryResult {
  id: string
  replayed: boolean
  statusCode?: number | null
  error?: string | null
}

// ─── Media ────────────────────────────────────────────────────────────────────

export type MediaPurpose =
  | "message"
  | "status"
  | "profile_photo"
  | "group_photo"
  | "channel"
  | "chatbot_asset"

export interface CreateMediaUploadParams {
  filename: string
  mimeType: string
  /** Exact size in bytes. */
  sizeBytes: number
  /** Hex SHA-256 of the bytes; checked on upload when sent. */
  sha256?: string
  purpose?: MediaPurpose
  /** How long the file stays available (60 s to 7 days, default 24 h). */
  ttlSeconds?: number
}

export interface Media {
  mediaId: string
  status: "pending_upload" | "ready" | "failed" | "deleted" | (string & {})
  filename?: string
  mimeType?: string
  detectedMime?: string | null
  sizeBytes?: number
  sha256?: string | null
  purpose?: string
  source?: "upload" | "import" | (string & {})
  createdAt?: string
  uploadedAt?: string | null
  uploadExpiresAt?: string
  expiresAt?: string
  error?: { code: string; message: string }
  /** Temporary (15 min) download URL. */
  downloadUrl?: string
  [key: string]: unknown
}

export interface MediaUpload extends Media {
  /** Single-use URL (15 min) for the bytes. No API key: the URL is the credential. */
  uploadUrl: string
  /** Host of `uploadUrl`, for an egress allowlist. */
  uploadHost?: string
  method?: string
  headers?: Record<string, string>
  curlExample?: string
  maxSizeBytes?: number
}

export interface UploadMediaParams {
  filename: string
  /** Declared type; defaults to the `Blob` type, then `application/octet-stream`. */
  mimeType?: string
  purpose?: MediaPurpose
  ttlSeconds?: number
  /** Compute and send the SHA-256 so the server checks the bytes. Default `true`. */
  checksum?: boolean
  /** Timeout of the byte upload (`PUT`), in milliseconds. Default: 5 minutes or the client timeout, whichever is longer. */
  uploadTimeout?: number
}

// ─── Webhooks ─────────────────────────────────────────────────────────────────

/**
 * Event names the server delivers (https://docs.wi.api.br/api/webhooks/#eventos).
 * `message.history`, `history.chats` and `history.contacts` are only delivered
 * to webhooks that list them by name.
 */
export const WEBHOOK_EVENTS = [
  "message",
  "message.sent",
  "receipt",
  "message.edit",
  "message.delete",
  "message.reaction",
  "poll.vote",
  "ai.generation.completed",
  "ai.image",
  "message.star",
  "message.delete_for_me",
  "message.undecryptable",
  "message.history",
  "history.sync",
  "history.chats",
  "history.contacts",
  "offline.sync",
  "connecting",
  "connected",
  "disconnected",
  "qr",
  "pairing.failed",
  "pairing.succeeded",
  "call_offer",
  "call_outgoing",
  "call_active",
  "call_terminate",
  "call_reject",
  "presence",
  "chat_presence",
  "contact.update",
  "picture.update",
  "contact.about",
  "user.status_mute",
  "pushname.self",
  "blocklist.update",
  "identity.change",
  "privacy.update",
  "chat.update",
  "group.update",
  "label.chat",
  "label.message",
  "label.edit",
  "newsletter.join",
  "newsletter.leave",
  "newsletter.mute",
  "newsletter.update",
  "account.restricted",
  "account.security",
  "appstate.error",
  "appstate.recovered",
  "connection.unstable",
  "connection.error",
  "call",
  "call_accepted",
  "call_accept_failed",
  "event.response",
  "event.response.failed",
  "passkey.request",
  "passkey.confirmation",
  "passkey.error",
  "call.transcript",
  "call.agent_state",
  "call.agent_result",
] as const

export type KnownWebhookEventType = (typeof WEBHOOK_EVENTS)[number]

/** Name of a delivered event. Open (`string & {}`): a newer server can add events. */
export type WebhookEventType =
  | KnownWebhookEventType
  /** @deprecated Never sent; the server sends `message.delete`. */
  | "message.deleted"
  /** @deprecated Never sent; calls arrive as `call_offer`. */
  | "call.incoming"
  /** @deprecated Never sent; an accepted call arrives as `call_accepted` (by this session) or `call_active`. */
  | "call.accepted"
  /** @deprecated Never sent; calls arrive as `call_reject`. */
  | "call.rejected"
  | (string & {})

/** Request headers of a webhook delivery: a `Headers` or a plain (Node) header object. */
export type WebhookHeaders = Headers | Record<string, string | string[] | undefined>

/**
 * Normalized delivery state of a `receipt`. Absent on receipt types that say
 * nothing about delivery (`retry`, `server-error`, `inactive`, `peer_msg`, `hist_sync`).
 */
export type ReceiptStatus = "delivered" | "read" | "played"

/**
 * Payload of the `receipt` event. One receipt can acknowledge several messages
 * (`messageIds`); in groups there is one receipt per participant.
 */
export interface ReceiptData {
  status?: ReceiptStatus
  /** Raw WhatsApp receipt type: "" (delivered), "sender", "read", "read-self", "played", "played-self", "retry", ... `type` carries the same value. */
  rawType: string
  type: string
  chat: string
  /** Who produced the receipt: the contact, or a group participant. */
  sender: string
  messageIds: string[]
  /** Unix seconds. */
  timestamp: number
  /** The receipt came from another device of your own account (`*-self`, `sender`). */
  isFromMe: boolean
  /** The acknowledged messages were sent by you: only these update the status of sent messages. */
  messageFromMe: boolean
  /** Author of the acknowledged messages when it is not you (group reads). */
  messageSender?: string
}

/**
 * Why a session went offline: the closed set the `disconnected` webhook uses.
 * `willReconnect` says what the engine does next; `resume` names the call that
 * brings the session back when it will not come back by itself.
 */
export const DISCONNECT_REASONS = [
  "transient",
  "manual",
  "paused",
  "logged_out",
  "replaced",
  "temporary_ban",
  "client_outdated",
  "connect_failure",
] as const

export type DisconnectReason = (typeof DISCONNECT_REASONS)[number]

/**
 * Payload of the `disconnected` event. `willReconnect` is always present: when
 * `reason` is not one you know (a newer server can add values), decide by it.
 * `reason` stays open (`string & {}`) so a new value never breaks decoding or
 * a `switch` with a `default` branch.
 */
export interface DisconnectedData {
  reason: DisconnectReason | (string & {})
  /** `true`: the engine reconnects by itself. `false`: offline until you act. */
  willReconnect: boolean
  /** Call that brings the session back: `connect` or `resume`. Only with `willReconnect: false`. */
  resume?: "connect" | "resume" | (string & {})
  /** Code from WhatsApp (`logged_out`, `temporary_ban`, `connect_failure`). */
  code?: number
  /** Diagnostic text; do not branch on it. `"local"` marks a logout you asked for. */
  detail?: string
  /** `temporary_ban`: length of the ban, in seconds. */
  expireSeconds?: number
  /** `temporary_ban`: seconds until the engine reconnects by itself. */
  retryAfterSeconds?: number
  /** Instant of the transition (engine clock, ISO 8601). */
  at?: string
  /** Where the session is after this event. */
  session?: WebhookSessionState
}

/** Payload of the `connecting` event. */
export interface ConnectingData {
  /** Instant of the transition (engine clock, ISO 8601). */
  at?: string
  session?: WebhookSessionState
}

/** How a pairing attempt links the device: `qr` (scan) or `code` (pairing code by phone number). */
export type PairingMethod = "qr" | "code"

/**
 * Why a pairing attempt ended without linking the number: the closed set the
 * `pairing.failed` webhook uses.
 *
 * - `timeout`: nobody read the QR or typed the code in time (the QR channel lasts about 160 s)
 * - `rejected`: WhatsApp refused the link
 * - `cancelled`: `disconnect` or `pause` ended the attempt
 * - `client_outdated`: WhatsApp refuses the connector's version
 * - `error`: any other failure
 */
export const PAIRING_FAILURE_REASONS = [
  "timeout",
  "rejected",
  "cancelled",
  "client_outdated",
  "error",
] as const

export type PairingFailedReason = (typeof PAIRING_FAILURE_REASONS)[number]

/**
 * Payload of the `pairing.failed` event. `reason` stays open (`string & {}`) so
 * a value a newer server adds never breaks decoding: treat an unknown one like
 * `error`.
 */
export interface PairingFailedData {
  method: PairingMethod | (string & {})
  reason: PairingFailedReason | (string & {})
  /** End of the attempt, ISO 8601. */
  at: string
}

/** Payload of the `pairing.succeeded` event, sent just before `connected`. */
export interface PairingSucceededData {
  method: PairingMethod | (string & {})
  /** End of the attempt, ISO 8601. */
  at: string
}

/**
 * Labels set on the session with `metadata` (`POST /sessions`, `PATCH /sessions/{id}`),
 * string to string. Up to 16 keys; keys 1-64 characters of `A-Za-z0-9_.-`, values up to 256.
 */
export type SessionMetadata = Record<string, string>

/** The session that produced the event. */
export interface WebhookEventSession {
  id: string
  name: string
  phone: string | null
}

interface WebhookEventBase<E extends WebhookEventType, T> {
  event: E
  session_id: string
  session?: WebhookEventSession
  /** The session's `metadata` when the event was sent: route on it without a lookup. `{}` when unset; absent on a server older than this field. */
  session_metadata?: SessionMetadata
  data: T
  timestamp: string
}

/**
 * Where the session is after a connection event (`connecting`, `qr`,
 * `connected`, `disconnected`), read after the change was stored. On a late
 * event, `status` shows the current state: compare `statusVersion`.
 */
export interface WebhookSessionState {
  status: SessionConnectionStatus
  /** State before this event; equal to `status` when the event changed nothing. */
  previousStatus: SessionConnectionStatus
  statusAt: string | null
  statusVersion: number
  account: SessionAccount
}

/** Payload of the `connected` event. */
export interface ConnectedData {
  phone?: string
  pushName?: string
  /** Raw platform name (`smba`, `android`, `iphone`...). */
  platform?: string
  /** `business` or `personal`. */
  accountType?: string
  /** Instant of the transition (engine clock, ISO 8601). */
  at?: string
  session?: WebhookSessionState
  /** `true` when the connected number differs from the one the session had. */
  phoneChanged?: boolean
  previousPhone?: string | null
}

/** Payload of the `qr` event: a new QR code to scan (a fresh one about every 20 s). */
export interface QREventData {
  /** Text of the QR code; render it as a QR or use `qrImage`. */
  code: string
  /** The same QR as a PNG data URI. */
  qrImage?: string
  at?: string
  session?: WebhookSessionState
}

/** Payload of the `poll.vote` event. */
export interface PollVoteData {
  chat: string
  sender: string
  /** ID of the poll message. */
  pollId: string
  /** ID of the vote message. */
  messageId: string
  fromMe: boolean
  timestamp: number
  /** Hex SHA-256 of each chosen option. Always present. */
  selectedOptionHashes: string[]
  /** Names of the chosen options, when the options of the poll are known. */
  votes?: string[]
  /** Only when the vote could not be decrypted. */
  error?: string
}

/** What changed on the session's own WhatsApp account (`account.security`). */
export type AccountSecurityKind =
  | "profile_picture_changed"
  | "profile_picture_removed"
  | "profile_name_changed"
  | "business_name_changed"
  | "about_changed"
  | "device_removed"
  | "session_replaced"
  | "device_linked"
  | "device_unlinked"
  | (string & {})

/** Payload of the `account.security` event. Ignore `kind` values you do not know. */
export interface AccountSecurityData {
  kind: AccountSecurityKind
  /** Who made the change: `wi`, `other_device` or `whatsapp`. */
  origin: "wi" | "other_device" | "whatsapp" | (string & {})
  /** ISO 8601 UTC. */
  at: string
  /** Depends on `kind`, e.g. `device`, `hosted`, `via` on `device_linked`. */
  detail?: Record<string, unknown>
}

/** Payload of the `account.restricted` event. */
export interface AccountRestrictedData {
  enforcement_type?: string
  /** `true` while the restriction holds; `false` when it is lifted. */
  is_active: boolean
  /** Unix seconds of the end of the restriction; `0` when WhatsApp does not say. */
  ends_at?: number
  [key: string]: unknown
}

/** Discriminated union of the events with a documented payload; narrow on `event`. */
export type KnownWebhookEvent =
  | WebhookEventBase<"message" | "message.sent", IncomingMessage>
  | WebhookEventBase<"receipt", ReceiptData>
  | WebhookEventBase<"connecting", ConnectingData>
  | WebhookEventBase<"connected", ConnectedData>
  | WebhookEventBase<"disconnected", DisconnectedData>
  | WebhookEventBase<"qr", QREventData>
  | WebhookEventBase<"pairing.failed", PairingFailedData>
  | WebhookEventBase<"pairing.succeeded", PairingSucceededData>
  | WebhookEventBase<"poll.vote", PollVoteData>
  | WebhookEventBase<"account.security", AccountSecurityData>
  | WebhookEventBase<"account.restricted", AccountRestrictedData>

export interface WebhookEvent<T = unknown> {
  event: WebhookEventType
  session_id: string
  session?: WebhookEventSession
  /** The session's `metadata` when the event was sent. `{}` when unset; absent on a server older than this field. */
  session_metadata?: SessionMetadata
  data: T
  timestamp: string
}

/** Message types of the `message` payload. Open to types a newer server may add. */
export type IncomingMessageType =
  | "text"
  | "image"
  | "audio"
  | "video"
  | "document"
  | "sticker"
  | "location"
  | "contact"
  | "poll"
  | "poll_result"
  | "button_response"
  | "list_response"
  | "group_invite"
  | "event"
  | "interactive"
  | "undecryptable"
  | "revoked"
  | "unknown"
  | (string & {})

export interface IncomingMessage {
  id: string
  chat: string
  /** Same as `chat`, for integrations written for other APIs. */
  chatId?: string
  /** Same as `chat`, for integrations written for other APIs. */
  remoteJid?: string
  /** Who sent the message. Empty on some `message.sent` echoes. */
  sender: string
  /** @deprecated Never sent; use `sender`. */
  from?: string
  /** Sender's profile name. */
  pushName?: string
  fromMe: boolean
  /** Only on `fromMe`: device that sent it (`0` is the phone). Absent when sent through the API. */
  senderDevice?: number
  isGroup?: boolean
  type: IncomingMessageType
  text?: string
  caption?: string
  mediaUrl?: string
  mimetype?: string
  filename?: string
  /** Audio: `true` for a voice note (push to talk). */
  ptt?: boolean
  /** Voice notes, when the session transcribes them. */
  transcript?: string
  transcriptLanguage?: string
  latitude?: number
  longitude?: number
  timestamp: number
  /** ID of the quoted message, when this is a reply. */
  replyTo?: string
  /** Author of the quoted message. */
  replyToParticipant?: string
  mentions?: string[]
  /** `button_response`: the button the user tapped (`id` is the one you set when sending). */
  button?: { id: string; text: string }
  /** `list_response`: the row the user chose. */
  list?: { rowId: string; title: string }
  quoted?: {
    id: string
    /** Author of the original message. */
    participant?: string
  }
  [key: string]: unknown
}

export interface WebhookHandlerOptions {
  /** Webhook secret for signature verification */
  secret: string
  /** Max age of the signature timestamp (`t` of `x-wi-signature-v2`) in seconds (replay protection). Default 300. */
  toleranceSeconds?: number
  /**
   * Accept a delivery signed only with the legacy `x-wi-signature` (no
   * timestamp, so it can be replayed). Default `false`. Every current
   * delivery carries `x-wi-signature-v2`.
   */
  allowLegacySignature?: boolean
  onReceipt?: (event: WebhookEvent<ReceiptData>) => void | Promise<void>
  onMessage?: (event: WebhookEvent<IncomingMessage>) => void | Promise<void>
  onMessageSent?: (event: WebhookEvent<IncomingMessage>) => void | Promise<void>
  onConnecting?: (event: WebhookEvent<ConnectingData>) => void | Promise<void>
  onConnected?: (event: WebhookEvent<ConnectedData>) => void | Promise<void>
  onDisconnected?: (event: WebhookEvent<DisconnectedData>) => void | Promise<void>
  onQR?: (event: WebhookEvent<QREventData>) => void | Promise<void>
  onPairingFailed?: (event: WebhookEvent<PairingFailedData>) => void | Promise<void>
  onPairingSucceeded?: (event: WebhookEvent<PairingSucceededData>) => void | Promise<void>
  onPollVote?: (event: WebhookEvent<PollVoteData>) => void | Promise<void>
  onAccountSecurity?: (event: WebhookEvent<AccountSecurityData>) => void | Promise<void>
  onAccountRestricted?: (event: WebhookEvent<AccountRestrictedData>) => void | Promise<void>
  /** Catch-all handler for any event type */
  onEvent?: (event: WebhookEvent) => void | Promise<void>
}
