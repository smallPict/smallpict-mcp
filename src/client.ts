import { SmallPictClient } from '@smallpict/sdk';

let clientInstance: SmallPictClient | null = null;

export function getSmallPictClient(): SmallPictClient {
  if (clientInstance) {
    return clientInstance;
  }

  const apiKey = process.env.SMALLPICT_API_KEY;
  const secretKey = process.env.SMALLPICT_SECRET_KEY;
  const baseUrl = process.env.SMALLPICT_BASE_URL || 'https://api.smallpict.app';

  if (!apiKey) {
    throw new Error(
      'Missing required environment variable SMALLPICT_API_KEY. Please provide SMALLPICT_API_KEY in MCP server configuration.'
    );
  }

  // How long optimize() waits for a job (ms) and how often it polls; the SDK defaults apply when unset.
  const waitTimeoutMs = Number(process.env.SMALLPICT_WAIT_TIMEOUT_MS) || undefined;
  const pollIntervalMs = Number(process.env.SMALLPICT_POLL_INTERVAL_MS) || undefined;

  clientInstance = new SmallPictClient({
    apiKey,
    secretKey,
    baseUrl,
    waitTimeoutMs,
    pollIntervalMs,
  });

  return clientInstance;
}
