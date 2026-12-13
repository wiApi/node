import type {
  CreateMediaUploadParams,
  Media,
  MediaUpload,
  UploadMediaParams,
  WiConfig,
} from "./types.ts"
import { WiError } from "./error.ts"
import { segment, send } from "./http.ts"

/** Large videos take longer than one API call to upload. */
const DEFAULT_UPLOAD_TIMEOUT = 5 * 60_000

/** Bytes accepted by {@link MediaClient.upload}. */
export type UploadBody = Blob | ArrayBuffer | Uint8Array

/**
 * Upload files once and send them by `mediaId` instead of a public URL
 * (`POST /media/uploads` → `PUT uploadUrl` → `POST /media/{id}/complete`).
 */
export class MediaClient {
  readonly #config: Required<WiConfig>

  constructor(config: Required<WiConfig>) {
    this.#config = config
  }

  /** Reserve a `mediaId` and a single-use upload URL (valid 15 minutes). */
  async createUpload(params: CreateMediaUploadParams): Promise<MediaUpload> {
    const { data } = await send<MediaUpload>(this.#config, {
      method: "POST",
      path: "/media/uploads",
      body: params,
    })
    return data
  }

  /** Confirm the upload and get the media metadata. Idempotent. */
  async complete(mediaId: string): Promise<Media> {
    const { data } = await send<Media>(this.#config, {
      method: "POST",
      path: `/media/${segment(mediaId)}/complete`,
    })
    return data
  }

  /**
   * Upload bytes in one call: reserves the upload, `PUT`s the bytes to the
   * signed URL (no API key is sent there) and confirms it. Returns the media,
   * whose `mediaId` goes in any media send.
   *
   * @example
   * const { mediaId } = await wi.media.upload(bytes, { filename: "report.pdf", mimeType: "application/pdf" })
   * await wi.session("my-instance").sendDocument({ to, mediaId, filename: "report.pdf" })
   */
  async upload(body: UploadBody, params: UploadMediaParams): Promise<Media> {
    const bytes = await toBytes(body)
    const mimeType =
      params.mimeType ||
      (body instanceof Blob && body.type ? body.type : "application/octet-stream")

    const create: CreateMediaUploadParams = {
      filename: params.filename,
      mimeType,
      sizeBytes: bytes.byteLength,
    }
    if (params.checksum !== false) create.sha256 = await sha256Hex(bytes)
    if (params.purpose !== undefined) create.purpose = params.purpose
    if (params.ttlSeconds !== undefined) create.ttlSeconds = params.ttlSeconds

    const upload = await this.createUpload(create)

    const controller = new AbortController()
    const timer = setTimeout(
      () => controller.abort(),
      params.uploadTimeout ?? Math.max(this.#config.timeout, DEFAULT_UPLOAD_TIMEOUT),
    )
    try {
      const res = await this.#config.fetch(upload.uploadUrl, {
        method: upload.method ?? "PUT",
        // Exactly the headers the server asks for; they already name the type.
        headers: upload.headers ?? { "content-type": mimeType },
        body: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
        signal: controller.signal,
      })
      if (!res.ok) throw await WiError.fromResponse(res)
    } finally {
      clearTimeout(timer)
    }

    return this.complete(upload.mediaId)
  }
}

async function toBytes(body: UploadBody): Promise<Uint8Array> {
  if (body instanceof Uint8Array) return body
  if (body instanceof ArrayBuffer) return new Uint8Array(body)
  return new Uint8Array(await body.arrayBuffer())
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  )
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
}
