import type { Capacity } from '@smallpict/sdk';
import { getSmallPictClient } from '../client.js';

export const quotaSchema = {};

export const formatBytes = (bytes: number) => {
  if (bytes >= 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  return (bytes / 1024).toFixed(1) + ' KB';
};

const LAPSE_STAGES: Record<string, string> = {
  grace: 'payment overdue, in grace',
  blocked: 'unpaid: files are not served and the account is read-only',
  deleting: 'unpaid: files are being deleted',
};

/** Capacity lines of `smallpict_get_quota`; a `null` member prints nothing. */
export function formatCapacity(c: Capacity): string {
  const lines = ['', '#### Capacity'];
  if (c.periodEnd) lines.push(`- **Period Ends**: ${c.periodEnd}`);
  if (c.storage) {
    const s = c.storage;
    lines.push(
      `- **Storage**: ${formatBytes(s.usedBytes)} / ${formatBytes(s.limitBytes)} (plan ${formatBytes(s.baseBytes)} + ${s.addonBlocks} add-on block(s) of 10 GB)`
    );
  }
  if (c.cdn) {
    lines.push(`- **CDN**: ${formatBytes(c.cdn.usedBytes)} / ${formatBytes(c.cdn.limitBytes)} (status \`${c.cdn.status}\`)`);
  }
  const b = c.booster;
  lines.push(`- **Boosters**: ${b.active ? 'active' : 'paused (kept, usable again with an active paid subscription)'}`);
  if (b.wpQuotaBytes !== null) lines.push(`  - WordPress quota: ${formatBytes(b.wpQuotaBytes)}`);
  if (b.apiTransforms !== null) lines.push(`  - API transforms: ${b.apiTransforms}`);
  if (b.cdnBytes !== null) lines.push(`  - CDN bandwidth: ${formatBytes(b.cdnBytes)}`);
  if (b.nextExpiry) {
    const e = b.nextExpiry;
    const units = e.kind === 'api_transforms' ? `${e.units} transforms` : formatBytes(e.units);
    lines.push(`  - Next expiry: ${units} (\`${e.kind}\`) on ${e.expiresAt}`);
  }
  if (c.lapse) {
    const when = c.lapse.deleteAfter ? `; managed files are deleted after ${c.lapse.deleteAfter}` : '';
    lines.push(`- **Unpaid Account**: ${LAPSE_STAGES[c.lapse.stage] ?? c.lapse.stage}${when}. Pay at ${c.manageUrl}`);
  }
  lines.push(`- **Manage Capacity**: ${c.manageUrl} (boosters and storage are bought in the dashboard only)`);
  return lines.join('\n') + '\n';
}

export async function handleGetQuota() {
  const client = getSmallPictClient();

  console.error('[smallpict-mcp] Fetching SmallPict account quota...');
  const quota = await client.getQuota();

  return {
    content: [
      {
        type: 'text' as const,
        text: `### 📊 SmallPict Quota & Plan Status
- **Current Plan**: \`${quota.plan.toUpperCase()}\`
- **Monthly Usage**: ${formatBytes(quota.bytesUsed)} / ${formatBytes(quota.quotaLimit)} (**${quota.quotaPercentage}%**)
- **CDN Egress Used**: ${formatBytes(quota.cdnEgressUsedBytes || 0)}
- **Active API Keys**: ${quota.activeKeysCount ?? 'N/A'}
- **Registered Sites**: ${quota.activeSitesCount ?? 'N/A'}
${quota.capacity ? formatCapacity(quota.capacity) : ''}`,
      },
    ],
  };
}
