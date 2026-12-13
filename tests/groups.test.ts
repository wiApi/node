import { describe, test, expect } from "bun:test"
import { Wi } from "../src/index.ts"
import { WiError } from "../src/error.ts"
import { mockFetch } from "./helpers/mockFetch.ts"

const BASE = "https://test.wi.api.br"
const KEY = "test-api-key-123"
const GROUP = "120363012345678901@g.us"

function groups(response: { status?: number; body?: unknown; headers?: Record<string, string> } = { body: { success: true } }) {
  const { fetch, requests } = mockFetch(response)
  const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
  return { groups: wi.session("my-instance").groups, requests }
}

describe("Groups.list", () => {
  test("GET /sessions/{id}/groups with no query by default", async () => {
    const body = [{ jid: GROUP, name: "Sales", participants: 12 }]
    const { groups: g, requests } = groups({ body })
    const res = await g.list()
    expect(requests[0]!.method).toBe("GET")
    expect(requests[0]!.url).toBe(`${BASE}/sessions/my-instance/groups`)
    expect(res).toEqual({ groups: body, total: null })
  })

  test("a session name outside Latin-1 is percent-encoded in the path", async () => {
    const { fetch, requests } = mockFetch({ body: [] })
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    await wi.session("Vendas – SP").groups.list()
    expect(new URL(requests[0]!.url).pathname).toBe(`/sessions/${encodeURIComponent("Vendas – SP")}/groups`)
  })

  test("sends query, fields, participants, limit and offset; reads X-Total-Count", async () => {
    const body = [{ jid: GROUP, name: "2 Maluco e 1 Placa", score: 0.93 }]
    const { groups: g, requests } = groups({ body, headers: { "x-total-count": "41" } })
    const res = await g.list({ query: "2 malucos", fields: ["jid", "name"], participants: false, limit: 20, offset: 40 })
    const url = new URL(requests[0]!.url)
    expect(url.pathname).toBe("/sessions/my-instance/groups")
    expect(Object.fromEntries(url.searchParams)).toEqual({
      query: "2 malucos",
      fields: "jid,name",
      participants: "false",
      limit: "20",
      offset: "40",
    })
    expect(res.total).toBe(41)
    expect(res.groups[0]!.score).toBe(0.93)
  })
})

describe("Groups routes", () => {
  const cases: Array<[string, (g: ReturnType<typeof groups>["groups"]) => Promise<unknown>, string, unknown]> = [
    ["create", (g) => g.create({ name: "Alpha", participants: ["5511999999999"], description: "Q1" }), "/groups/create", { name: "Alpha", participants: ["5511999999999"], description: "Q1" }],
    ["updateParticipants", (g) => g.updateParticipants({ groupJid: GROUP, participants: ["5511999999999"], action: "add" }), "/groups/participants", { groupJid: GROUP, participants: ["5511999999999"], action: "add" }],
    ["addParticipants", (g) => g.addParticipants(GROUP, ["5511999999999"]), "/groups/participants", { groupJid: GROUP, participants: ["5511999999999"], action: "add" }],
    ["removeParticipants", (g) => g.removeParticipants(GROUP, ["5511999999999"]), "/groups/participants", { groupJid: GROUP, participants: ["5511999999999"], action: "remove" }],
    ["promoteParticipants", (g) => g.promoteParticipants(GROUP, ["5511999999999"]), "/groups/participants", { groupJid: GROUP, participants: ["5511999999999"], action: "promote" }],
    ["demoteParticipants", (g) => g.demoteParticipants(GROUP, ["5511999999999"]), "/groups/participants", { groupJid: GROUP, participants: ["5511999999999"], action: "demote" }],
    ["info", (g) => g.info(GROUP), "/groups/info", { groupJid: GROUP }],
    ["participantsDetailed", (g) => g.participantsDetailed(GROUP), "/groups/participants/detailed", { groupJid: GROUP }],
    ["inviteLink", (g) => g.inviteLink(GROUP), "/groups/invitelink", { groupJid: GROUP }],
    ["revokeInviteLink", (g) => g.revokeInviteLink(GROUP), "/groups/invitelink/revoke", { groupJid: GROUP }],
    ["inviteInfo", (g) => g.inviteInfo("ABC123xyz"), "/groups/inviteinfo", { inviteCode: "ABC123xyz" }],
    ["inviteInfo by link", (g) => g.inviteInfo({ link: "https://chat.whatsapp.com/ABC123xyz" }), "/groups/inviteinfo", { link: "https://chat.whatsapp.com/ABC123xyz" }],
    ["inviteInfo from a message", (g) => g.inviteInfo({ groupJid: GROUP, inviterJid: "5511@s.whatsapp.net", inviteCode: "ABC", expiration: 1_800_000_000 }), "/groups/inviteinfo", { groupJid: GROUP, inviterJid: "5511@s.whatsapp.net", inviteCode: "ABC", expiration: 1_800_000_000 }],
    ["join", (g) => g.join("ABC123xyz"), "/groups/join", { inviteCode: "ABC123xyz" }],
    ["join by link", (g) => g.join({ link: "https://chat.whatsapp.com/ABC123xyz" }), "/groups/join", { link: "https://chat.whatsapp.com/ABC123xyz" }],
    ["leave", (g) => g.leave(GROUP), "/groups/leave", { groupJid: GROUP }],
    ["setName", (g) => g.setName(GROUP, "Sales 2027"), "/groups/name", { groupJid: GROUP, name: "Sales 2027" }],
    ["setTopic", (g) => g.setTopic(GROUP, "Internal"), "/groups/topic", { groupJid: GROUP, topic: "Internal" }],
    ["setPhoto", (g) => g.setPhoto(GROUP, "data:image/jpeg;base64,AA"), "/groups/photo", { groupJid: GROUP, image: "data:image/jpeg;base64,AA" }],
    ["setPhoto by mediaId", (g) => g.setPhoto(GROUP, { mediaId: "med_1" }), "/groups/photo", { groupJid: GROUP, mediaId: "med_1" }],
    ["removePhoto", (g) => g.removePhoto(GROUP), "/groups/photo/remove", { groupJid: GROUP }],
    ["setAnnounce", (g) => g.setAnnounce(GROUP, true), "/groups/announce", { groupJid: GROUP, announce: true }],
    ["setLocked", (g) => g.setLocked(GROUP, false), "/groups/locked", { groupJid: GROUP, locked: false }],
    ["setEphemeral", (g) => g.setEphemeral(GROUP, 604_800), "/groups/ephemeral", { groupJid: GROUP, expiration: 604800 }],
    ["sendInvite", (g) => g.sendInvite({ groupJid: GROUP, numbers: ["5511999999999"], description: "Join us" }), "/groups/send-invite", { groupJid: GROUP, numbers: ["5511999999999"], description: "Join us" }],
    ["setJoinApproval", (g) => g.setJoinApproval(GROUP, true), "/groups/settings/join-approval", { groupJid: GROUP, enabled: true }],
    ["setMemberAddMode", (g) => g.setMemberAddMode(GROUP, "admin_add"), "/groups/settings/member-add-mode", { groupJid: GROUP, mode: "admin_add" }],
    ["updateJoinRequests", (g) => g.updateJoinRequests({ groupJid: GROUP, jids: ["5511999999999"], action: "approve" }), "/groups/join-requests/update", { groupJid: GROUP, jids: ["5511999999999"], action: "approve" }],
    ["joinRequests", (g) => g.joinRequests(GROUP), "/groups/join-requests", { groupJid: GROUP }],
  ]

  for (const [name, call, path, body] of cases) {
    test(`${name} posts to ${path} with session_id`, async () => {
      const { groups: g, requests } = groups()
      await call(g)
      expect(requests[0]!.method).toBe("POST")
      expect(requests[0]!.url).toBe(`${BASE}${path}?session_id=my-instance`)
      expect(requests[0]!.body).toEqual(body)
    })
  }

  test("info returns the group with the session role", async () => {
    const group = {
      jid: GROUP,
      name: "Sales",
      participants: 2,
      announce: false,
      locked: true,
      me: { jid: "5511999999999@s.whatsapp.net", isAdmin: true, isSuperAdmin: true },
    }
    const { groups: g } = groups({ body: { success: true, group } })
    const res = await g.info(GROUP)
    expect(res.group.me?.isAdmin).toBe(true)
    expect(res.group.locked).toBe(true)
  })

  test("joinRequests and updateJoinRequests unwrap their arrays", async () => {
    const { fetch } = mockFetch([
      { body: { requests: [{ jid: "5511@s.whatsapp.net", requestedAt: "2026-12-01T10:00:00Z" }] } },
      { body: { updated: [{ jid: "5511@s.whatsapp.net", role: "participant" }] } },
    ])
    const g = new Wi({ apiKey: KEY, baseUrl: BASE, fetch }).session("s").groups
    expect(await g.joinRequests(GROUP)).toHaveLength(1)
    expect((await g.updateJoinRequests({ groupJid: GROUP, jids: ["5511"], action: "approve" }))[0]!.role).toBe("participant")
  })

  test("not being an admin throws 403 group_admins_only", async () => {
    const { groups: g } = groups({ status: 403, body: { error: { code: "group_admins_only", message: "admins only" } } })
    const err = await g.setName(GROUP, "x").catch((e: unknown) => e)
    expect(err).toBeInstanceOf(WiError)
    expect((err as WiError).code).toBe("group_admins_only")
  })

  test("a session outside the group throws 403 not_in_group", async () => {
    const { groups: g } = groups({ status: 403, body: { error: { code: "not_in_group", message: "not in group" } } })
    const err = await g.info(GROUP).catch((e: unknown) => e)
    expect((err as WiError).status).toBe(403)
    expect((err as WiError).code).toBe("not_in_group")
  })
})
