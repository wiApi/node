import type { WiConfig } from "./types.ts"
import { WiError } from "./error.ts"

export type QueryValue = string | number | boolean | undefined

export interface RequestSpec {
  method: "GET" | "POST" | "PATCH" | "DELETE"
  /** Path below the base URL, starting with `/`. */
  path: string
  query?: Record<string, QueryValue>
  body?: unknown
  /**
   * Session ID or name for the routes that are not under `/sessions/{id}`
   * (`/chat/*`, `/groups/*`, `/user/*`). Sent as the `session_id` query
   * parameter, which the API reads like the `x-instance` header: a header
   * cannot carry a name outside Latin-1 (`Vendas – SP`), a query can.
   */
  instance?: string
  idempotencyKey?: string
  /** Overrides the client timeout, in milliseconds. */
  timeout?: number
}

export interface HttpResponse<T> {
  data: T
  headers: Headers
}

/** Percent-encodes one path segment (session names may hold spaces and other characters). */
export function segment(value: string): string {
  return encodeURIComponent(value)
}

/**
 * Sends one request to the API and decodes the JSON body.
 * Non-2xx responses throw a {@link WiError}. An empty body resolves to `undefined`.
 */
export async function send<T>(
  config: Required<WiConfig>,
  spec: RequestSpec,
): Promise<HttpResponse<T>> {
  let url = `${config.baseUrl}${spec.path}`
  const params = new URLSearchParams()
  if (spec.instance !== undefined) params.set("session_id", spec.instance)
  for (const [key, value] of Object.entries(spec.query ?? {})) {
    if (value !== undefined) params.set(key, String(value))
  }
  const qs = params.toString()
  if (qs) url += `?${qs}`

  const headers: Record<string, string> = { "x-api-key": config.apiKey }
  if (spec.method !== "GET") headers["content-type"] = "application/json"
  if (spec.idempotencyKey !== undefined) headers["idempotency-key"] = spec.idempotencyKey

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), spec.timeout ?? config.timeout)

  try {
    const init: RequestInit = { method: spec.method, headers, signal: controller.signal }
    if (spec.method !== "GET") {
      init.body = spec.body !== undefined ? JSON.stringify(spec.body) : null
    }
    const res = await config.fetch(url, init)

    if (!res.ok) throw await WiError.fromResponse(res)
    const text = await res.text()
    return { data: (text ? JSON.parse(text) : undefined) as T, headers: res.headers }
  } finally {
    clearTimeout(timer)
  }
}
