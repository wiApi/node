import { describe, test, expect } from "bun:test"
import { Wi } from "../src/index.ts"
import { WiError } from "../src/error.ts"
import { mockFetch } from "./helpers/mockFetch.ts"

const BASE = "https://test.wi.api.br"
const KEY = "test-api-key-123"
const UPLOAD_URL = "https://up.test.wi.api.br/u/med_1?exp=1&sig=abc"

const created = {
  mediaId: "med_1",
  status: "pending_upload",
  uploadUrl: UPLOAD_URL,
  method: "PUT",
  headers: { "content-type": "application/pdf" },
}
const ready = { mediaId: "med_1", status: "ready", sizeBytes: 5, mimeType: "application/pdf" }

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("")
}

describe("Media", () => {
  test("createUpload posts the file description", async () => {
    const { fetch, requests } = mockFetch({ status: 201, body: created })
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    const res = await wi.media.createUpload({ filename: "a.pdf", mimeType: "application/pdf", sizeBytes: 5, ttlSeconds: 3600 })
    expect(requests[0]!.method).toBe("POST")
    expect(requests[0]!.url).toBe(`${BASE}/media/uploads`)
    expect(requests[0]!.body).toEqual({ filename: "a.pdf", mimeType: "application/pdf", sizeBytes: 5, ttlSeconds: 3600 })
    expect(res.uploadUrl).toBe(UPLOAD_URL)
  })

  test("complete posts to /media/:id/complete", async () => {
    const { fetch, requests } = mockFetch({ body: ready })
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    expect((await wi.media.complete("med_1")).status).toBe("ready")
    expect(requests[0]!.url).toBe(`${BASE}/media/med_1/complete`)
  })

  test("upload reserves, PUTs the bytes without the API key, and completes", async () => {
    const { fetch, requests } = mockFetch([{ status: 201, body: created }, { body: ready }, { body: ready }])
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    const media = await wi.media.upload(new TextEncoder().encode("%PDF-"), { filename: "a.pdf", mimeType: "application/pdf" })

    expect(requests.map((r) => [r.method, r.url])).toEqual([
      ["POST", `${BASE}/media/uploads`],
      ["PUT", UPLOAD_URL],
      ["POST", `${BASE}/media/med_1/complete`],
    ])
    expect(requests[0]!.body).toEqual({
      filename: "a.pdf",
      mimeType: "application/pdf",
      sizeBytes: 5,
      sha256: await sha256("%PDF-"),
    })
    expect(requests[1]!.headers["x-api-key"]).toBeUndefined()
    expect(requests[1]!.headers["content-type"]).toBe("application/pdf")
    expect(requests[1]!.body).toBe("%PDF-")
    expect(media.mediaId).toBe("med_1")
  })

  test("upload takes the type from a Blob and can skip the checksum", async () => {
    const { fetch, requests } = mockFetch([{ status: 201, body: created }, { body: ready }, { body: ready }])
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    await wi.media.upload(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }), { filename: "a.png", checksum: false })
    expect(requests[0]!.body).toEqual({ filename: "a.png", mimeType: "image/png", sizeBytes: 3 })
  })

  test("a failed PUT throws WiError and does not complete", async () => {
    const { fetch, requests } = mockFetch([
      { status: 201, body: created },
      { status: 422, body: { error: { code: "mime_mismatch", message: "not a pdf" } } },
    ])
    const wi = new Wi({ apiKey: KEY, baseUrl: BASE, fetch })
    const err = await wi.media.upload(new Uint8Array([1, 2, 3]), { filename: "a.pdf", mimeType: "application/pdf" }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(WiError)
    expect((err as WiError).code).toBe("mime_mismatch")
    expect(requests).toHaveLength(2)
  })
})
