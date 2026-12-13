/**
 * Stable `error.code` values documented by the API (https://docs.wi.api.br/api/errors/).
 * Branch on these, never on `message`. The union stays open (`string & {}`):
 * a newer server can add codes without breaking a `switch` with a `default` branch.
 */
export type WiErrorCode =
  // auth and limits
  | "unauthorized"
  | "api_key_expired"
  | "rate_limited"
  | "send_rate_exceeded"
  | "sending_frozen"
  | "payment_required"
  // permission
  | "key_forbidden"
  | "ip_not_allowed"
  | "session_forbidden"
  | "instance_limit"
  | "no_organization"
  | "chat_refused"
  | "not_in_group"
  | "group_admins_only"
  // session and connection
  | "session_not_found"
  | "session_not_in_installation"
  | "session_name_ambiguous"
  | "missing_session"
  | "not_connected"
  | "logged_out"
  | "engine_unreachable"
  | "engine_error"
  | "service_unavailable"
  | "upstream_error"
  // request
  | "invalid_input"
  | "invalid_jid"
  | "invalid_name"
  | "invalid_metadata"
  | "invalid_events"
  | "invalid_idempotency_key"
  | "url_not_allowed"
  | "not_found"
  | "not_on_whatsapp"
  | "name_taken"
  | "conflict"
  | "idempotency_conflict"
  | "idempotency_in_progress"
  | "interactive_not_delivered"
  | "media_failed"
  | "upload_failed"
  | "media_gone"
  | "unsupported"
  // media by mediaId
  | "media_not_found"
  | "media_not_ready"
  | "media_too_large"
  | "upload_url_invalid"
  | "upload_url_expired"
  | "upload_already_used"
  | "size_mismatch"
  | "hash_mismatch"
  | "mime_mismatch"
  | "internal_error"
  | (string & {})

export interface WiErrorOptions {
  /** Seconds to wait before retrying, from the body (`retryAfterSeconds`) or the `Retry-After` header. */
  retryAfterSeconds?: number
  /** Extra fields of the error body besides `code` and `message` (e.g. `requiredScope`, `reason`, `frozenAt`). */
  details?: Record<string, unknown>
}

export class WiError extends Error {
  /** HTTP status of the response. */
  readonly status: number
  /** Stable error code sent by the API, when there is one. */
  readonly code: WiErrorCode | undefined
  /**
   * Seconds to wait before retrying. Set on `429` (`rate_limited`,
   * `send_rate_exceeded`) and on errors that send `Retry-After`
   * (`service_unavailable`, `idempotency_in_progress`).
   */
  readonly retryAfterSeconds: number | undefined
  /** Extra fields of the error body besides `code` and `message`. Empty when there are none. */
  readonly details: Record<string, unknown>

  constructor(message: string, status: number, code?: string, options: WiErrorOptions = {}) {
    super(message)
    this.name = "WiError"
    this.status = status
    this.code = code
    this.retryAfterSeconds = options.retryAfterSeconds
    this.details = options.details ?? {}
  }

  /** `true` for `429`: wait `retryAfterSeconds` and repeat. */
  get isRateLimited(): boolean {
    return this.status === 429
  }

  static async fromResponse(res: Response): Promise<WiError> {
    let message = `HTTP ${res.status}`
    let code: string | undefined
    let retryAfterSeconds: number | undefined
    const details: Record<string, unknown> = {}

    try {
      const body = await res.json() as Record<string, unknown>
      // Current shape: { error: { code, message, ...extra } }. Legacy flat shape
      // { error: string, message?, code? } is still read (engine/compat routes).
      const nested = body.error && typeof body.error === "object"
        ? body.error as Record<string, unknown>
        : null
      const source = nested ?? body
      if (nested) {
        if (typeof nested.message === "string") message = nested.message
        if (typeof nested.code === "string") code = nested.code
      } else {
        if (typeof body.message === "string") message = body.message
        if (typeof body.error === "string") message = body.error
        if (typeof body.code === "string") code = body.code
      }
      for (const [key, value] of Object.entries(source)) {
        if (key === "code" || key === "message" || key === "error") continue
        details[key] = value
      }
      const fromBody = source.retryAfterSeconds ?? body.retryAfterSeconds
      if (typeof fromBody === "number" && Number.isFinite(fromBody)) retryAfterSeconds = fromBody
    } catch {
      // non-JSON body
    }

    if (retryAfterSeconds === undefined) {
      retryAfterSeconds = parseRetryAfter(res.headers.get("retry-after"))
    }

    return new WiError(
      message,
      res.status,
      code,
      retryAfterSeconds === undefined ? { details } : { retryAfterSeconds, details },
    )
  }
}

/** `Retry-After` is either delta-seconds or an HTTP date. */
function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined
  const trimmed = value.trim()
  if (/^\d+$/.test(trimmed)) return Number(trimmed)
  const at = Date.parse(trimmed)
  if (Number.isNaN(at)) return undefined
  return Math.max(0, Math.ceil((at - Date.now()) / 1000))
}
