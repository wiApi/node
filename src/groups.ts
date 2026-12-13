import type {
  CreateGroupParams,
  CreateGroupResult,
  DetailedParticipantsResult,
  GroupEphemeralExpiration,
  GroupInfoResult,
  GroupInviteInfoResult,
  GroupInviteRef,
  GroupJoinRequest,
  GroupOperationResult,
  GroupSummary,
  InviteLinkResult,
  JoinGroupResult,
  ListGroupsParams,
  ListGroupsResult,
  SendGroupInviteParams,
  SendGroupInviteResult,
  UpdatedParticipant,
  UpdateJoinRequestsParams,
  UpdateParticipantsParams,
  UpdateParticipantsResult,
  WiConfig,
} from "./types.ts"
import { segment, send } from "./http.ts"

/**
 * Group routes of a session (`/groups/*`, session sent as `session_id`).
 * Most changes require the session to be a group admin; WhatsApp refusals
 * come back as `403` (`chat_refused`, `forbidden`).
 */
export class Groups {
  readonly #session: string
  readonly #config: Required<WiConfig>

  constructor(session: string, config: Required<WiConfig>) {
    this.#session = session
    this.#config = config
  }

  async #post<T>(path: string, body: unknown): Promise<T> {
    const { data } = await send<T>(this.#config, {
      method: "POST",
      path,
      body,
      instance: this.#session,
    })
    return data
  }

  /**
   * List the session's groups (`GET /sessions/{id}/groups`). With `query` the
   * results are sorted by relevance (`score`); with `query`, `fields`, `limit`
   * or `offset` the server paginates and `total` carries `X-Total-Count`.
   */
  async list(params: ListGroupsParams = {}): Promise<ListGroupsResult> {
    const { data, headers } = await send<unknown>(this.#config, {
      method: "GET",
      path: `/sessions/${segment(this.#session)}/groups`,
      query: {
        query: params.query,
        fields: params.fields?.join(","),
        participants: params.participants,
        limit: params.limit,
        offset: params.offset,
      },
    })
    const total = headers.get("x-total-count")
    return {
      groups: toGroupList(data),
      total: total !== null && /^\d+$/.test(total) ? Number(total) : null,
    }
  }

  /** Create a group and add the participants. */
  create(params: CreateGroupParams): Promise<CreateGroupResult> {
    return this.#post("/groups/create", params)
  }

  /**
   * Add, remove, promote or demote members (`POST /groups/participants`).
   * Admins only. The request succeeds once WhatsApp answers; each member's
   * outcome is in `participants` (`success: false` with WhatsApp's `status`).
   */
  updateParticipants(params: UpdateParticipantsParams): Promise<UpdateParticipantsResult> {
    return this.#post("/groups/participants", params)
  }

  addParticipants(groupJid: string, participants: string[]): Promise<UpdateParticipantsResult> {
    return this.updateParticipants({ groupJid, participants, action: "add" })
  }

  removeParticipants(groupJid: string, participants: string[]): Promise<UpdateParticipantsResult> {
    return this.updateParticipants({ groupJid, participants, action: "remove" })
  }

  /** Make members admins. */
  promoteParticipants(groupJid: string, participants: string[]): Promise<UpdateParticipantsResult> {
    return this.updateParticipants({ groupJid, participants, action: "promote" })
  }

  /** Remove admin rights. */
  demoteParticipants(groupJid: string, participants: string[]): Promise<UpdateParticipantsResult> {
    return this.updateParticipants({ groupJid, participants, action: "demote" })
  }

  /** Group details: members, admins, settings and the session's own role (`me`). */
  info(groupJid: string): Promise<GroupInfoResult> {
    return this.#post("/groups/info", { groupJid })
  }

  /** Members with their role (`participant`, `admin`, `superadmin`) and phone JID when known. */
  participantsDetailed(groupJid: string): Promise<DetailedParticipantsResult> {
    return this.#post("/groups/participants/detailed", { groupJid })
  }

  /** Current invite link. */
  inviteLink(groupJid: string): Promise<InviteLinkResult> {
    return this.#post("/groups/invitelink", { groupJid })
  }

  /** Invalidate the current invite link and get a new one. Admins only. */
  revokeInviteLink(groupJid: string): Promise<InviteLinkResult> {
    return this.#post("/groups/invitelink/revoke", { groupJid })
  }

  /**
   * Details of a group before joining: by invite code, full link
   * (`{ link }`), or an invite that arrived as a message
   * (`{ groupJid, inviterJid, inviteCode, expiration }`).
   */
  inviteInfo(invite: GroupInviteRef): Promise<GroupInviteInfoResult> {
    return this.#post("/groups/inviteinfo", inviteBody(invite))
  }

  /** Join a group by invite code (the last part of the link) or full link (`{ link }`). */
  join(invite: string | { link: string }): Promise<JoinGroupResult> {
    return this.#post("/groups/join", inviteBody(invite))
  }

  leave(groupJid: string): Promise<GroupOperationResult> {
    return this.#post("/groups/leave", { groupJid })
  }

  /** Rename the group (up to 100 characters). */
  setName(groupJid: string, name: string): Promise<GroupOperationResult> {
    return this.#post("/groups/name", { groupJid, name })
  }

  /** Change the group description. */
  setTopic(groupJid: string, topic: string): Promise<GroupOperationResult> {
    return this.#post("/groups/topic", { groupJid, topic })
  }

  /**
   * Set the group photo: an `http(s)` URL or base64 image (with or without a
   * data URI prefix), or `{ mediaId }` of a file uploaded with `wi.media.upload`.
   */
  setPhoto(groupJid: string, image: string | { mediaId: string }): Promise<GroupOperationResult> {
    return this.#post(
      "/groups/photo",
      typeof image === "string" ? { groupJid, image } : { groupJid, mediaId: image.mediaId },
    )
  }

  removePhoto(groupJid: string): Promise<GroupOperationResult> {
    return this.#post("/groups/photo/remove", { groupJid })
  }

  /** `true`: only admins send messages. */
  setAnnounce(groupJid: string, announce: boolean): Promise<GroupOperationResult> {
    return this.#post("/groups/announce", { groupJid, announce })
  }

  /** `true`: only admins edit name, description and photo. */
  setLocked(groupJid: string, locked: boolean): Promise<GroupOperationResult> {
    return this.#post("/groups/locked", { groupJid, locked })
  }

  /** Disappearing messages: `86400` (24 h), `604800` (7 days), `7776000` (90 days) or `0` (off). */
  setEphemeral(groupJid: string, expiration: GroupEphemeralExpiration): Promise<GroupOperationResult> {
    return this.#post("/groups/ephemeral", { groupJid, expiration })
  }

  /** Send the group invite card to each number. Admins only; per-number failures go in `failed`. */
  sendInvite(params: SendGroupInviteParams): Promise<SendGroupInviteResult> {
    return this.#post("/groups/send-invite", params)
  }

  /** Pending join requests (needs join approval on). Admins only. */
  async joinRequests(groupJid: string): Promise<GroupJoinRequest[]> {
    const data = await this.#post<{ requests?: GroupJoinRequest[] }>("/groups/join-requests", { groupJid })
    return data?.requests ?? []
  }

  /** Approve or reject join requests. Admins only. */
  async updateJoinRequests(params: UpdateJoinRequestsParams): Promise<UpdatedParticipant[]> {
    const data = await this.#post<{ updated?: UpdatedParticipant[] }>("/groups/join-requests/update", params)
    return data?.updated ?? []
  }

  /** `true`: people using the invite link wait for approval. Admins only. */
  setJoinApproval(groupJid: string, enabled: boolean): Promise<{ success: true }> {
    return this.#post("/groups/settings/join-approval", { groupJid, enabled })
  }

  /** Who can add members: `admin_add` (admins only) or `all_member_add`. Admins only. */
  setMemberAddMode(
    groupJid: string,
    mode: "admin_add" | "all_member_add",
  ): Promise<{ success: true }> {
    return this.#post("/groups/settings/member-add-mode", { groupJid, mode })
  }
}

function inviteBody(invite: GroupInviteRef): Record<string, unknown> {
  return typeof invite === "string" ? { inviteCode: invite } : invite
}

function toGroupList(data: unknown): GroupSummary[] {
  if (Array.isArray(data)) return data as GroupSummary[]
  if (data && typeof data === "object") {
    const groups = (data as Record<string, unknown>).groups
    if (Array.isArray(groups)) return groups as GroupSummary[]
  }
  return []
}
