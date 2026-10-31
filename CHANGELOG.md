# Changelog

All notable changes to `@smallpict/mcp` are recorded here, newest first.

## [0.0.5] - 2026-10-31

Not released yet: needs the `@smallpict/sdk` release with `folder` (FLD-03), `capacity`, `upgradeUrl` (SDK-02) and `deliveryModes` (MCP-02). Tested against the local `smallpict-node` build.

### Added
- **`mode: "auto"` on `smallpict_optimize_image`** (CMP-07): the server picks the quality per image from a visual score and ignores `quality`. Plans: WP Pro and Business, Velocity, Momentum and sandbox; a server without auto enabled answers `invalid_mode`.
- **Capacity in `smallpict_get_quota`.** Storage used/limit (plan + add-on blocks), CDN used/limit and status, booster balances with active/paused state and the lot that expires first, the unpaid-account stage and deletion date, the period end and the dashboard link (`manage_url`). `null` members are left out; an older server without `capacity` gives the same output as before.
- **Readable quota and capacity errors.** A `402` or `409` capacity error on `smallpict_optimize_image` or `smallpict_purge_cdn_cache` returns a tool error with the server's reason, the deletion date for a read-only account, and `upgrade_url`. The link is shown, never opened; no tool buys capacity (D-25).
- **BYO purges.** When the server reports `delivery_modes: ["byo"]`, the purge result says the purge was sent to the customer's own CDN.
- **`folder` on `smallpict_optimize_image`.** Sent as the upload folder; the result shows the folder the server stored (lower case), or `none`.
- **Folder purges on `smallpict_purge_cdn_cache`.** `purgeType: "folder"` with `folder` purges that upload folder and its sub-folders.
- **Readable error for the hourly purge limit.** A `429 purge_rate_limited` on a `folder` or `all` purge returns a tool error after one request, without credentials in the text.

### Changed
- **`quality` is no longer sent when it is not set.** The tool sent `quality: 80` on every request, so `mode: "extreme"` without a quality gave lossy Q80 sized files. Now the server default per mode applies: 80 for `lossy`, a default per output format for `extreme`. `lossy` results are unchanged. Needs the `@smallpict/sdk` release with the same fix (CMP-04); older SDK versions still send 80.
- README: `extreme` example without `quality`; the `quality` description no longer says "default 80".
- `urls` on `smallpict_purge_cdn_cache` is optional; it is still required for `purgeType: "url"`, checked before any request.

## [0.0.4] - 2026-10-29

Not released yet: it needs `@smallpict/sdk` 0.0.7, the first Node SDK release with `mode`.

### Added
- **`mode` on `smallpict_optimize_image`.** `lossy` (default), `extreme` or `lossless`, sent to the API as the compression mode. The server checks it against the plan.
- **Applied mode and quality in the tool output.** The result shows `mode_applied` and `quality_applied` as reported by the job status, not the values that were requested. Before the encoder has run, it says "not reported yet".
- **Readable error for a mode outside the plan.** A `403 mode_not_in_plan` response returns a tool error that names the requested mode and lists `allowed_modes`.
- `npm test` (`node:test` through `tsx`), also run in CI.

### Changed
- `quality` description: the server applies the minimum quality of each mode, so the quality used can be higher than requested.
- Requires `@smallpict/sdk` `^0.0.7` (was `^0.0.2`).

### Deprecated
- **`lossless` on `smallpict_optimize_image`.** Use `mode: "lossless"`. `lossless: true` without `mode` is sent as `mode: "lossless"`; `lossless: true` with another mode fails validation before any request. No removal date is set yet.

### Fixed
- **Lossless requests were optimized lossy.** The tool sent `lossless`, which the API never read; it now sends `mode`.
