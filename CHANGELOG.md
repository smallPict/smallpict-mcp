# Changelog

All notable changes to `@smallpict/mcp` are recorded here, newest first.

## [0.0.5] - 2026-11-05

Requires `@smallpict/sdk` `^0.0.8` (was `^0.0.7`), the Node SDK release whose `optimize()` uploads the bytes and waits for the job.

### Fixed
- **`smallpict_optimize_image` returns a real result.** The SDK used to stop after `POST /v1/optimize`, which only queues the job, so the worker failed every job with "client upload never arrived" while the tool reported success with an empty URL and 0 % saved. The tool now gets the finished job from the SDK: delivery URL, output format, bytes saved, mode and quality applied, all from the job status. The separate status poll after `optimize()` is gone.
- **A failed job is a tool error, never a success.** The text carries the server's reason (for example `client upload never arrived`) and the job id. A job still running after the wait timeout is a tool error naming the job id.
- `outputPath` downloads from the delivery URL of the finished job, which exists now.

### Changed
- Remote `filePath` URLs are downloaded by the server process and uploaded as bytes, since the API does not fetch URLs. The content type comes from the download, else from the file extension.
- `SMALLPICT_WAIT_TIMEOUT_MS` (default 120000) and `SMALLPICT_POLL_INTERVAL_MS` (default 1000) set how long a tool call waits for the job and how often it polls.
- "Mode Applied" / "Quality Applied" say `not reported` (instead of `not reported yet`) when the finished job has no encoder report, which happens when the file was kept as it was.

### Deferred
- `package-lock.json` still resolves `@smallpict/sdk` 0.0.7: run `npm install` after `@smallpict/sdk` 0.1.0 is on npm. `npm ci` fails until then. The tests in this release ran against a local pack of the SDK.

## [0.0.4] - 2026-11-02

Requires `@smallpict/sdk` `^0.0.7` (was `^0.0.2`), the first Node SDK release with `mode`, `folder`, `capacity`, `upgradeUrl` and `deliveryModes`.

### Added
- **`mode` on `smallpict_optimize_image`.** `lossy` (default), `extreme`, `lossless` or `auto`, sent to the API as the compression mode. The server checks it against the plan.
- **Applied mode and quality in the tool output.** The result shows `mode_applied` and `quality_applied` as reported by the job status, not the values that were requested. Before the encoder has run, it says "not reported yet".
- **Readable error for a mode outside the plan.** A `403 mode_not_in_plan` response returns a tool error that names the requested mode and lists `allowed_modes`.
- **`mode: "auto"` on `smallpict_optimize_image`** (CMP-07): the server picks the quality per image from a visual score and ignores `quality`. Plans: WP Pro and Business, Velocity, Momentum and sandbox; a server without auto enabled answers `invalid_mode`.
- **Capacity in `smallpict_get_quota`.** Storage used/limit (plan + add-on blocks), CDN used/limit and status, booster balances with active/paused state and the lot that expires first, the unpaid-account stage and deletion date, the period end and the dashboard link (`manage_url`). `null` members are left out; an older server without `capacity` gives the same output as before.
- **Readable quota and capacity errors.** A `402` or `409` capacity error on `smallpict_optimize_image` or `smallpict_purge_cdn_cache` returns a tool error with the server's reason, the deletion date for a read-only account, and `upgrade_url`. The link is shown, never opened; no tool buys capacity (D-25).
- **BYO purges.** When the server reports `delivery_modes: ["byo"]`, the purge result says the purge was sent to the customer's own CDN.
- **`folder` on `smallpict_optimize_image`.** Sent as the upload folder; the result shows the folder the server stored (lower case), or `none`.
- **Folder purges on `smallpict_purge_cdn_cache`.** `purgeType: "folder"` with `folder` purges that upload folder and its sub-folders.
- **Readable error for the hourly purge limit.** A `429 purge_rate_limited` on a `folder` or `all` purge returns a tool error after one request, without credentials in the text.
- `npm test` (`node:test` through `tsx`), also run in CI.

### Changed
- **`quality` is no longer sent when it is not set.** The tool sent `quality: 80` on every request, so `mode: "extreme"` without a quality gave lossy Q80 sized files. Now the server default per mode applies: 80 for `lossy`, a default per output format for `extreme`. `lossy` results are unchanged. Needs the `@smallpict/sdk` release with the same fix (CMP-04); older SDK versions still send 80.
- README: `extreme` example without `quality`; the `quality` description no longer says "default 80".
- `urls` on `smallpict_purge_cdn_cache` is optional; it is still required for `purgeType: "url"`, checked before any request.
- `quality` description: the server applies the minimum quality of each mode, so the quality used can be higher than requested.

### Deprecated
- **`lossless` on `smallpict_optimize_image`.** Use `mode: "lossless"`. `lossless: true` without `mode` is sent as `mode: "lossless"`; `lossless: true` with another mode fails validation before any request. No removal date is set yet.

### Fixed
- **Lossless requests were optimized lossy.** The tool sent `lossless`, which the API never read; it now sends `mode`.
