# @smallpict/mcp

Official **Model Context Protocol (MCP)** server for [SmallPict](https://smallpict.app), the high-performance image optimization and AVIF/WebP transcoding platform.

This MCP server equips AI coding assistants (such as **Claude Desktop**, **Cursor**, **Windsurf**, and **Antigravity**) with direct capabilities to compress, transcode, and maintain web image assets.

---

## Capabilities / Tools

1. **`smallpict_optimize_image`**:
   - Compresses local image files or remote URLs to **WebP** or **AVIF**.
   - `mode`: `lossy` (default), `extreme` (smallest files) or `lossless` (pixel-perfect). The server checks the mode against your plan; a mode outside it returns the modes your plan allows.
   - `quality` (1-100, default 80). The server applies the minimum quality of each mode, so the quality used can be higher.
   - `lossless: true` is deprecated: it is treated as `mode: "lossless"` when `mode` is not set, and combining it with another mode is a validation error.
   - Downscaling constraints: `maxDimension` (longest edge), `maxWidth`, and `maxHeight`.
   - Automatically writes the optimized image back to the workspace if `outputPath` is provided.
   - `folder` (optional, e.g. `blog/2026`): 1-3 segments of `a-z`, `0-9`, `-` or `_`. The server lower-cases it and stores the file in that folder; the result shows the stored folder.
   - Outputs full telemetry: original size, compressed size, percentage saved (up to 85%), and the mode and quality the server applied (`mode_applied`, `quality_applied`).
2. **`smallpict_get_quota`**:
   - Inspects the account's active plan, processed bytes, and remaining monthly quota.
3. **`smallpict_purge_cdn_cache`**:
   - Invalidates cached asset URLs on Cloudflare Edge CDN PoPs globally.
   - `purgeType`: `url` (default, the listed `urls`), `folder` (one upload `folder` and its sub-folders) or `all` (every file of the account). `folder` and `all` purges are limited per hour by the server; the limit returns a tool error and is not retried.

---

## Installation & Setup

### 1. Build from Source
```bash
cd /Users/ariefjr/Documents/hermoves-id/wordpres-plugins/smallpict-mcp
npm install
npm run build
```

### 2. Configure in Claude Desktop
Add the following to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "smallpict": {
      "command": "node",
      "args": ["/Users/ariefjr/Documents/hermoves-id/wordpres-plugins/smallpict-mcp/dist/index.js"],
      "env": {
        "SMALLPICT_API_KEY": "sp_sdk_live_...",
        "SMALLPICT_SECRET_KEY": "sp_sec_..."
      }
    }
  }
}
```

### 3. Configure in Cursor (`~/.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "smallpict": {
      "command": "node",
      "args": ["/Users/ariefjr/Documents/hermoves-id/wordpres-plugins/smallpict-mcp/dist/index.js"],
      "env": {
        "SMALLPICT_API_KEY": "sp_sdk_live_...",
        "SMALLPICT_SECRET_KEY": "sp_sec_..."
      }
    }
  }
}
```

---

## Environment Variables
- `SMALLPICT_API_KEY` (Required): Your API key (`sp_sdk_...` or sandbox evaluation key `sp_test_...`).
- `SMALLPICT_SECRET_KEY` (Required for HMAC): Your API secret key.
- `SMALLPICT_BASE_URL` (Optional): API endpoint URL (default: `https://api.smallpict.app`).
