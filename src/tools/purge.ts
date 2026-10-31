import { z } from 'zod';
import { RateLimitError } from '@smallpict/sdk';
import { getSmallPictClient } from '../client.js';
import { capacityErrorResult } from './capacity-error.js';

export const purgeSchema = {
  urls: z.array(z.string()).optional().describe("Asset URLs to invalidate on the CDN (required for purgeType 'url')"),
  purgeType: z
    .enum(['url', 'folder', 'all'])
    .default('url')
    .optional()
    .describe("Purge scope: 'url' (the listed URLs, default), 'folder' (one upload folder and its sub-folders) or 'all' (every file of the account). 'folder' and 'all' are limited per hour by the server."),
  folder: z
    .string()
    .optional()
    .describe("Upload folder to purge, e.g. 'blog/2026'; required for purgeType 'folder', ignored otherwise"),
};

export async function handlePurge(args: { urls?: string[]; purgeType?: 'url' | 'folder' | 'all'; folder?: string }) {
  const client = getSmallPictClient();
  const purgeType = args.purgeType || 'url';
  const urls = args.urls ?? [];
  if (purgeType === 'url' && urls.length === 0) {
    throw new Error("urls is required for purgeType 'url'.");
  }
  const scope = purgeType === 'folder' ? `folder \`${args.folder ?? ''}\`` : purgeType === 'all' ? 'all files' : `${urls.length} asset(s)`;

  console.error(`[smallpict-mcp] Purging ${scope.replace(/`/g, '')} from CDN edge cache...`);
  let response;
  try {
    response = await client.purgeCdn({
      urls,
      purgeType,
      ...(purgeType === 'folder' ? { folder: args.folder } : {}),
    });
  } catch (err) {
    // The hourly folder/all limit: retrying soon does not help, so say so instead of failing opaquely.
    if (err instanceof RateLimitError && purgeType !== 'url') {
      return {
        isError: true,
        content: [
          {
            type: 'text' as const,
            text: `The hourly limit for \`${purgeType}\` purges is reached (${err.message}). Try again later, or purge single URLs with purgeType 'url'.`,
          },
        ],
      };
    }
    const capacity = capacityErrorResult(err);
    if (capacity) return capacity;
    throw err;
  }

  const byo = response.deliveryModes?.includes('byo')
    ? "\n- **CDN**: sent to your own CDN (BYO delivery); it purges there, not on smallPict's CDN"
    : '';
  const purged = purgeType === 'url' ? `- **Purged URLs**:\n${urls.map((u) => `  - \`${u}\``).join('\n')}` : `- **Scope**: ${scope}`;
  return {
    content: [
      {
        type: 'text' as const,
        text: `### 🚀 SmallPict CDN Cache Purged
- **Status**: \`success\`
${purged}
- **Message**: ${response.message || 'Assets successfully purged from Cloudflare edge locations'}${byo}
`,
      },
    ],
  };
}
