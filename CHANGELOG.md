# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.0] - 2026-12-13

Covers API 1.42.0. Every 0.2.0 method and export still exists. Check before upgrading:

- `verifyWebhook` and `createWebhookHandler` now reject a delivery without `x-wi-signature-v2` (every current delivery has it). Only a receiver behind something that strips that header needs `allowLegacySignature: true`, which gives up replay protection.
- Webhook payload types follow what the server sends, so code that read fields the server never sent stops compiling: `QREventData.qr` is `code`, `IncomingMessage.from` is optional (use `sender`), `quoted` is `{ id, participant? }`, `CreateGroupResult` is `{ success, group }`.
- Routes outside `/sessions/{id}` send the session as `?session_id=` instead of the `x-instance` header.
- `events` on `webhooks.create` / `update` no longer accepts `"messages"` or `"connection"` (the API always answered `400 invalid_events`): subscribe `message` and `connected`.
- `webhooks.create()` without `secret` now generates one, so that webhook's deliveries are signed. Store the returned `secret`.

### Added
- Interactive sends: `sendButtons` (`/chat/send/buttons`), `sendCta` (`/chat/send/cta`: `url`, `copy` and `call` buttons, `image` / `video` / `document` header) and `sendList` (`/chat/send/list`)
- Optional `{ idempotencyKey }` second argument on every send: sent as the `Idempotency-Key` header
- `SendTextParams`: `replyTo`, `mentionAll`, `linkPreview`; media sends: `replyTo`, `mentions`, `mentionAll` and `mediaId` in place of `url`; stickers: `emojis`, `packName`, `publisher`, `accessibilityLabel`, `audio`; polls: `maxAnswers`, `endTime`, `hideParticipantName`, `allowAddOption`, `pollType`, `correctAnswer`
- `status({ wait, since })` long poll; `SessionStatus` gains `status`, `paused`, `canSend`, `canSendReason`, `statusVersion`, `changed`, `pushName`, `account`, `lastPairing`, `lastDisconnect`. `connect()` returns `{ success, qr? }`, `qr()` returns `qrImage`, `status`, `connected`, `phone`; `pairPhone()` returns `code`
- `pause()` and `resume()`
- `checkNumber(phone)` (`/user/check`)
- `session.groups`: `list` (`query`, `fields`, `participants`, `limit`, `offset`, `total` from `X-Total-Count`), `create`, `info`, `participantsDetailed`, `inviteLink`, `revokeInviteLink`, `inviteInfo`, `join`, `leave`, `setName`, `setTopic`, `setPhoto`, `removePhoto`, `setAnnounce`, `setLocked`, `setEphemeral`, `sendInvite`, `joinRequests`, `updateJoinRequests`, `setJoinApproval`, `setMemberAddMode`
- `session.webhooks`: `list` (with `nextCursor`), `create`, `update`, `delete` (incl. `legacySignatures`, `label`, `headers`, `retryCount`), `deliveries` (`since`, `event`) and `replay`
- `wi.media`: `createUpload`, `complete` and `upload` (reserve, `PUT` the bytes, confirm) to send files by `mediaId`
- `WiError`: `retryAfterSeconds` (body `retryAfterSeconds` or `Retry-After` header), `details` (other fields of the error body), `isRateLimited`, and the `WiErrorCode` union with the documented codes (`send_rate_exceeded`, `sending_frozen`, `payment_required`, `logged_out`, `interactive_not_delivered`, `not_on_whatsapp`, `not_in_group`, `group_admins_only`, ...)
- `editMessage` (`/chat/send/edit`), `deleteMessage` (`/chat/delete`) and `sendVoice` (text to speech, `/sessions/{id}/messages/send-voice`)
- Group members: `updateParticipants` and `addParticipants` / `removeParticipants` / `promoteParticipants` / `demoteParticipants` (`/groups/participants`), with the per-member outcome; `create` takes `description`; `inviteInfo` and `join` take a full link; `setPhoto` takes `{ mediaId }`
- `onConnecting` and `onAccountRestricted` handlers; `MessageResponse.replayed`; `MediaUpload.uploadHost`; `UploadMediaParams.uploadTimeout` (default 5 minutes)
- `WEBHOOK_EVENTS` and `KnownWebhookEventType` with the current event catalog; payload types `ConnectedData`, `QREventData`, `WebhookSessionState`, `PollVoteData`, `AccountSecurityData`, `AccountRestrictedData`; `onPollVote` and `onAccountSecurity` handlers; `IncomingMessage` gains `sender`, `pushName`, `senderDevice`, `isGroup`, `replyTo`, `replyToParticipant`, `mentions`, `button`, `list`

### Changed
- `quoted` (message ID) on `sendText`, `sendImage` and `sendVideo` is sent as `replyTo`, the field of the API contract
- The session ID is percent-encoded in the path; an empty 2xx body resolves to `undefined` instead of failing to parse
- Routes outside `/sessions/{id}` (`/chat/*`, `/groups/*`, `/user/check`) name the session in the `session_id` query parameter, not the `x-instance` header: a header cannot carry a name outside Latin-1 (`Vendas – SP`), where `fetch` threw before sending. `groups.list()` uses `GET /sessions/{id}/groups`
- `verifyWebhook` and `createWebhookHandler` reject a delivery without `x-wi-signature-v2`. Before, a delivery carrying only the legacy `x-wi-signature` was accepted, so anyone holding a captured delivery could drop the v2 header and replay it. `allowLegacySignature: true` restores the old behaviour
- `session.webhooks.create()` generates a 256-bit `secret` when none is given: a webhook without one is delivered unsigned
- `expressWebhookMiddleware` verifies a raw `Buffer` body (`express.raw()`) and `rawBody` as bytes
- Webhook payload types follow what the server sends: `QREventData.code` (was `qr`, never sent), `IncomingMessage.sender` is required and `from` optional, `quoted` is `{ id, participant? }`, `ptt` / `transcript` / `chatId` / `remoteJid` typed, `ConnectedData` gains `pushName` / `platform` / `accountType`, `DisconnectedData` gains `at` / `session`, the envelope gains `session { id, name, phone }`; `CreateGroupResult` is `{ success, group }`; `GroupSummary.participants` is the count (members in `participantList`)
- Media upload `PUT` sends exactly the headers the server returned (no duplicated `Content-Type`)
- `WebhookSubscription` no longer offers `messages` / `connection` (the API answers `400 invalid_events`); `WEBHOOK_EVENTS` adds `call`, `call_accepted`, `call_accept_failed`, `event.response`, `event.response.failed`, `passkey.*`; `WebhookEventType` is open (`string & {}`)
- Dev dependencies: `@types/node` 26.6.12, `bun-types` 1.4.5

### Deprecated
- `quoted` (string) on send params: use `replyTo`
- `WebhookEventType` members not in the event catalog: `message.deleted` (now `message.delete`), `call.incoming`, `call.accepted`, `call.rejected` (calls arrive as `call_offer`, `call_active`, `call_reject`, ...)
- `IncomingMessage.from`: not in the documented payload; use `sender`

## [0.2.0] - 2026-11-13

### Added
- `pairing.failed` / `pairing.succeeded` events: `PairingFailedData` (`method`, `reason`, `at`), `PairingSucceededData`, the `PairingFailedReason` union and the `PAIRING_FAILURE_REASONS` list; `onPairingFailed` and `onPairingSucceeded` are typed with them. `reason` stays open to values a newer server adds, so treat an unknown one like `error`
- `disconnected` event: `DisconnectedData` (`reason`, always-present `willReconnect`, `resume`, `code`, `detail`, `expireSeconds`, `retryAfterSeconds`), the `DisconnectReason` union and the `DISCONNECT_REASONS` list; `onDisconnected` is typed with it. `reason` stays open to values a newer server adds, so decide by `willReconnect` when you do not know it
- `verifyWebhook(rawBody, headers, secret, { toleranceSeconds })`: verifies `x-wi-signature-v2` (HMAC of `<t>.<body>`) with replay protection (default tolerance 300 s); falls back to the legacy `x-wi-signature` only when no v2 header is sent
- `receipt` event: `ReceiptData` / `ReceiptStatus` types, `KnownWebhookEvent` discriminated union and an `onReceipt` handler

### Changed
- `createWebhookHandler` verifies with `verifyWebhook` and accepts `toleranceSeconds`

### Fixed
- TypeScript resolves the package types under `moduleResolution: "bundler"`, `"node16"` and `"nodenext"`: `exports` lists `types` first for `import` (`index.d.ts`) and `require` (`index.d.cts`). Before, the `types` condition came last and was never used

## [0.1.1] - 2026-09-03

### Added
- Comprehensive test suite with 57 unit tests covering client lifecycle, message sending, and webhooks
- Injectable `fetch` interface for test mocking without global state pollution
- Full HMAC-SHA256 signature verification tests

### Fixed
- Corrected repository and bug tracker URLs to point to `wiApi/node`
- Standardized package metadata and npm registry links

## [0.1.0] - 2026-09-03

### Added
- Initial release of the official wi-api Node.js SDK
- Support for session management (connect, QR, pair-phone, disconnect, logout)
- Message dispatching for text, image, audio, video, document, location, contact, poll, sticker, reaction
- Webhook verification utilities and framework adapters
