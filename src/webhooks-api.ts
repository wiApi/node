import type {
  CreateWebhookParams,
  DeleteWebhookResult,
  ListDeliveriesParams,
  ListWebhooksParams,
  ListWebhooksResult,
  ReplayDeliveryResult,
  UpdateWebhookParams,
  Webhook,
  WebhookDelivery,
  WiConfig,
} from "./types.ts"
import { segment, send } from "./http.ts"

/** 256 random bits as hex. */
function randomSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}

/** Webhook registrations of a session (`/webhooks`). */
export class Webhooks {
  readonly #session: string
  readonly #config: Required<WiConfig>

  constructor(session: string, config: Required<WiConfig>) {
    this.#session = session
    this.#config = config
  }

  /** One page of the session's webhooks, newest first, without `secret`. */
  async list(params: ListWebhooksParams = {}): Promise<ListWebhooksResult> {
    const { data, headers } = await send<Webhook[]>(this.#config, {
      method: "GET",
      path: "/webhooks",
      query: {
        sessionId: this.#session,
        mine: params.mine ? "true" : undefined,
        limit: params.limit,
        cursor: params.cursor,
      },
    })
    return { webhooks: data ?? [], nextCursor: headers.get("x-next-cursor") }
  }

  /**
   * Register a webhook. Without `secret` the SDK generates one, so every
   * delivery is signed. `secret` is only returned here: store it.
   */
  async create(params: CreateWebhookParams): Promise<Webhook> {
    const { data } = await send<Webhook>(this.#config, {
      method: "POST",
      path: "/webhooks",
      body: { sessionId: this.#session, ...params, secret: params.secret ?? randomSecret() },
    })
    return data
  }

  async update(webhookId: string, params: UpdateWebhookParams): Promise<Webhook> {
    const { data } = await send<Webhook>(this.#config, {
      method: "PATCH",
      path: `/webhooks/${segment(webhookId)}`,
      body: params,
    })
    return data
  }

  async delete(webhookId: string): Promise<DeleteWebhookResult> {
    const { data } = await send<DeleteWebhookResult>(this.#config, {
      method: "DELETE",
      path: `/webhooks/${segment(webhookId)}`,
    })
    return data
  }

  /**
   * Recent deliveries of a webhook (the latest 50 that match the filters).
   * After downtime, filter by `since` and replay what is missing.
   */
  async deliveries(webhookId: string, params: ListDeliveriesParams = {}): Promise<WebhookDelivery[]> {
    const since = params.since instanceof Date ? params.since.toISOString() : params.since
    const { data } = await send<WebhookDelivery[]>(this.#config, {
      method: "GET",
      path: `/webhooks/${segment(webhookId)}/deliveries`,
      query: { since, event: params.event },
    })
    return data ?? []
  }

  /** Send the original payload of a delivery again, with the same delivery ID. */
  async replay(webhookId: string, deliveryId: string): Promise<ReplayDeliveryResult> {
    const { data } = await send<ReplayDeliveryResult>(this.#config, {
      method: "POST",
      path: `/webhooks/${segment(webhookId)}/deliveries/${segment(deliveryId)}/replay`,
    })
    return data
  }
}
