import type { WiConfig } from "./types.ts"
import type {
  CheckNumberResult,
  ConnectResult,
  DeleteMessageParams,
  EditMessageParams,
  MarkReadParams,
  MessageResponse,
  PairPhoneResult,
  PauseResult,
  PresenceParams,
  QRCode,
  ResumeResult,
  SendAudioParams,
  SendButtonsParams,
  SendContactParams,
  SendCtaParams,
  SendDocumentParams,
  SendImageParams,
  SendLinkParams,
  SendListParams,
  SendLocationParams,
  SendOptions,
  SendPollParams,
  SendReactionParams,
  SendStickerParams,
  SendTextParams,
  SendVideoParams,
  SendVoiceParams,
  SessionStatus,
  SessionStatusOptions,
} from "./types.ts"
import { Groups } from "./groups.ts"
import { segment, send } from "./http.ts"
import type { RequestSpec } from "./http.ts"
import { Webhooks } from "./webhooks-api.ts"

/** Extra time on top of `wait` before a long poll is aborted, in milliseconds. */
const LONG_POLL_MARGIN = 10_000

export class Session {
  readonly id: string
  /** Group routes of this session. */
  readonly groups: Groups
  /** Webhook registrations of this session. */
  readonly webhooks: Webhooks
  readonly #config: Required<WiConfig>

  constructor(id: string, config: Required<WiConfig>) {
    this.id = id
    this.#config = config
    this.groups = new Groups(id, config)
    this.webhooks = new Webhooks(id, config)
  }

  // ─── HTTP ──────────────────────────────────────────────────────────────────

  async #request<T>(spec: RequestSpec): Promise<T> {
    const { data } = await send<T>(this.#config, {
      ...spec,
      path: `/sessions/${segment(this.id)}${spec.path}`,
    })
    return data
  }

  #post<T>(path: string, body?: unknown, options?: SendOptions): Promise<T> {
    const spec: RequestSpec = { method: "POST", path, body }
    if (options?.idempotencyKey !== undefined) spec.idempotencyKey = options.idempotencyKey
    return this.#request(spec)
  }

  #get<T>(path: string): Promise<T> {
    return this.#request({ method: "GET", path })
  }

  /** `/chat/*` routes: the session goes in `session_id` (same as `x-instance`). */
  async #sendInstance(path: string, body: unknown, options?: SendOptions): Promise<MessageResponse> {
    const spec: RequestSpec = { method: "POST", path, body, instance: this.id }
    if (options?.idempotencyKey !== undefined) spec.idempotencyKey = options.idempotencyKey
    const { data } = await send<Partial<MessageResponse> & { messageid?: string }>(this.#config, spec)
    const messageId = data?.messageId ?? data?.messageid ?? data?.id ?? ""
    return { ...data, messageId, id: data?.id ?? messageId }
  }

  // ─── Session lifecycle ─────────────────────────────────────────────────────

  /**
   * Current session status. With `wait` (1 to 50 s) it becomes a long poll:
   * it answers as soon as `statusVersion` passes `since` or the status
   * changes, or at the end of the wait with `changed: false`.
   *
   * @example
   * let { statusVersion } = await session.status()
   * const next = await session.status({ wait: 30, since: statusVersion })
   */
  status(options: SessionStatusOptions = {}): Promise<SessionStatus> {
    const spec: RequestSpec = {
      method: "GET",
      path: "/status",
      query: { wait: options.wait, since: options.since },
    }
    if (options.wait !== undefined) {
      spec.timeout = Math.max(this.#config.timeout, options.wait * 1000 + LONG_POLL_MARGIN)
    }
    return this.#request(spec)
  }

  /** Current QR code (`qr` string and `qrImage` PNG data URI) and the connection state behind it. */
  qr(): Promise<QRCode> {
    return this.#get("/qr")
  }

  /** Start the connection flow. Waits for the first QR when the number is not paired yet. */
  connect(): Promise<ConnectResult> {
    return this.#post("/connect")
  }

  /** Disconnect from WhatsApp (keeps session keys) */
  disconnect(): Promise<void> {
    return this.#post("/disconnect")
  }

  /** Logout and delete session keys */
  logout(): Promise<void> {
    return this.#post("/logout")
  }

  /** Durable pause: survives restarts and turns off automatic reconnection. */
  pause(): Promise<PauseResult> {
    return this.#post("/pause")
  }

  /** Clear the pause and reconnect. `qr` only comes when the number needs pairing. */
  resume(): Promise<ResumeResult> {
    return this.#post("/resume")
  }

  /**
   * Pair with a phone number instead of scanning QR.
   * Returns a 8-character pairing code to enter on the phone.
   */
  pairPhone(phone: string): Promise<PairPhoneResult> {
    return this.#post("/pairphone", { phone })
  }

  // ─── Send ──────────────────────────────────────────────────────────────────

  sendText(params: SendTextParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#post("/messages/send-text", withReplyTo(params), options)
  }

  /** Send an image by `url` or `mediaId`. */
  sendImage(params: SendImageParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#post("/messages/send-image", withReplyTo(params), options)
  }

  /** Send an audio by `url` or `mediaId`; `ptt: true` sends a voice note. */
  sendAudio(params: SendAudioParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#post("/messages/send-audio", params, options)
  }

  sendVideo(params: SendVideoParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#post("/messages/send-video", withReplyTo(params), options)
  }

  sendDocument(params: SendDocumentParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#post("/messages/send-document", params, options)
  }

  sendLocation(params: SendLocationParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#post("/messages/send-location", params, options)
  }

  sendContact(params: SendContactParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#post("/messages/send-contact", params, options)
  }

  sendSticker(params: SendStickerParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#post("/messages/send-sticker", params, options)
  }

  sendPoll(params: SendPollParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#post("/messages/send-poll", params, options)
  }

  sendLink(params: SendLinkParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#post("/messages/send-link", params, options)
  }

  react(params: SendReactionParams): Promise<void> {
    return this.#post("/chat/react", params)
  }

  /**
   * Turn `text` into speech with the session's voice (or `voice`) and send it
   * as a voice note. Needs a voice key on the account (`POST /sessions/{id}/messages/send-voice`).
   */
  sendVoice(params: SendVoiceParams): Promise<MessageResponse> {
    return this.#post("/messages/send-voice", params)
  }

  /** Replace the text of a message this session sent (`POST /chat/send/edit`). */
  editMessage(params: EditMessageParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#sendInstance("/chat/send/edit", params, options)
  }

  /**
   * Delete a message for everyone (`POST /chat/delete`). In groups an admin
   * can delete someone else's message: pass `fromMe: false` and `participant`.
   */
  async deleteMessage(params: DeleteMessageParams): Promise<{ success: boolean }> {
    const { data } = await send<{ success: boolean }>(this.#config, {
      method: "POST",
      path: "/chat/delete",
      body: params,
      instance: this.id,
    })
    return data
  }

  // ─── Interactive ───────────────────────────────────────────────────────────
  // Unofficial WhatsApp formats: a refusal comes back as
  // `422 interactive_not_delivered`, and retrying does not help.

  /** Up to 3 quick-reply buttons (`POST /chat/send/buttons`). */
  sendButtons(params: SendButtonsParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#sendInstance("/chat/send/buttons", params, options)
  }

  /**
   * 1 to 3 action buttons (open a link, copy a code, call a number), with an
   * optional image, video or document header (`POST /chat/send/cta`).
   */
  sendCta(params: SendCtaParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#sendInstance("/chat/send/cta", params, options)
  }

  /** List of options in sections (`POST /chat/send/list`). */
  sendList(params: SendListParams, options?: SendOptions): Promise<MessageResponse> {
    return this.#sendInstance("/chat/send/list", params, options)
  }

  // ─── Chat ──────────────────────────────────────────────────────────────────

  markRead(params: MarkReadParams): Promise<void> {
    return this.#post("/chat/markread", params)
  }

  presence(params: PresenceParams): Promise<void> {
    return this.#post("/chat/presence", params)
  }

  // ─── Contacts ──────────────────────────────────────────────────────────────

  /**
   * Check whether a number has a WhatsApp account and under which JID.
   * Brazilian numbers are checked with and without the 9th digit, like sends.
   */
  async checkNumber(phone: string): Promise<CheckNumberResult> {
    const { data } = await send<CheckNumberResult>(this.#config, {
      method: "POST",
      path: "/user/check",
      body: { phone },
      instance: this.id,
    })
    return data
  }
}

/** Sends the deprecated `quoted` (message ID) as the contract field `replyTo`. */
function withReplyTo<T extends { quoted?: string; replyTo?: string }>(
  params: T,
): Omit<T, "quoted"> {
  if (params.quoted === undefined) return params
  const { quoted, ...rest } = params
  return rest.replyTo === undefined ? { ...rest, replyTo: quoted } : rest
}
