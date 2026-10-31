import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const API_KEY = 'sp_sdk_testkey1234567890abcdef';
const SECRET = 'sec_testsecret12345678';
process.env.SMALLPICT_API_KEY = API_KEY;
process.env.SMALLPICT_SECRET_KEY = SECRET;
process.env.SMALLPICT_BASE_URL = 'https://api.test';

type Call = { method: string; url: string; body: any };
let calls: Call[] = [];
let respond: (call: Call) => { status: number; body: unknown } = () => ({ status: 500, body: {} });

// The SDK client is a singleton that binds globalThis.fetch once, so tests swap `respond` instead.
globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
  const call = { method: init?.method ?? 'GET', url: String(input), body: init?.body ? JSON.parse(String(init.body)) : undefined };
  calls.push(call);
  const { status, body } = respond(call);
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;

const { handleGetQuota } = await import('../src/tools/quota.js');
const { handleOptimize } = await import('../src/tools/optimize.js');
const { handlePurge } = await import('../src/tools/purge.js');

const GiB = 1024 ** 3;
const MANAGE = 'https://smallpict.app/dashboard/billing';
const base = { plan: 'pro', bytes_used: 512 * 1024 * 1024, quota_limit: 2 * GiB, quota_percentage: 25, cdn_egress_used_bytes: 3 * GiB, active_keys_count: 1, active_sites_count: 2 };

async function quotaText(body: Record<string, unknown>) {
  respond = () => ({ status: 200, body });
  const res = await handleGetQuota();
  return res.content[0].text;
}

const HEADER = `### 📊 SmallPict Quota & Plan Status
- **Current Plan**: \`PRO\`
- **Monthly Usage**: 512.00 MB / 2.00 GB (**25%**)
- **CDN Egress Used**: 3.00 GB
- **Active API Keys**: 1
- **Registered Sites**: 2
`;

test('snapshot: WordPress account with storage, CDN, booster and next expiry', async () => {
  const text = await quotaText({
    ...base,
    capacity: {
      period_end: '2026-11-30T00:00:00Z',
      storage: { limit_bytes: 30 * GiB, used_bytes: 12 * GiB, base_bytes: 20 * GiB, addon_blocks: 1 },
      cdn: { limit_bytes: 100 * GiB, used_bytes: 85 * GiB, status: 'warn_80' },
      booster: {
        active: true,
        wp_quota_bytes: 5 * GiB,
        api_transforms: null,
        cdn_bytes: 50 * GiB,
        next_expiry: { kind: 'cdn_bytes', units: 50 * GiB, expires_at: '2027-10-01T00:00:00Z' },
      },
      lapse: null,
      manage_url: MANAGE,
    },
  });
  assert.equal(
    text,
    HEADER +
      `
#### Capacity
- **Period Ends**: 2026-11-30T00:00:00Z
- **Storage**: 12.00 GB / 30.00 GB (plan 20.00 GB + 1 add-on block(s) of 10 GB)
- **CDN**: 85.00 GB / 100.00 GB (status \`warn_80\`)
- **Boosters**: active
  - WordPress quota: 5.00 GB
  - CDN bandwidth: 50.00 GB
  - Next expiry: 50.00 GB (\`cdn_bytes\`) on 2027-10-01T00:00:00Z
- **Manage Capacity**: ${MANAGE} (boosters and storage are bought in the dashboard only)
`
  );
});

test('snapshot: API account, frozen booster, unpaid account; null members are not shown', async () => {
  const text = await quotaText({
    ...base,
    capacity: {
      period_end: '2026-11-30T00:00:00Z',
      storage: { limit_bytes: 50 * GiB, used_bytes: 10 * GiB, base_bytes: 50 * GiB, addon_blocks: 0 },
      cdn: null,
      booster: { active: false, wp_quota_bytes: null, api_transforms: 5000, cdn_bytes: null, next_expiry: null },
      lapse: { stage: 'blocked', delete_after: '2027-01-15T00:00:00Z' },
      manage_url: MANAGE,
    },
  });
  assert.equal(
    text,
    HEADER +
      `
#### Capacity
- **Period Ends**: 2026-11-30T00:00:00Z
- **Storage**: 10.00 GB / 50.00 GB (plan 50.00 GB + 0 add-on block(s) of 10 GB)
- **Boosters**: paused (kept, usable again with an active paid subscription)
  - API transforms: 5000
- **Unpaid Account**: unpaid: files are not served and the account is read-only; managed files are deleted after 2027-01-15T00:00:00Z. Pay at ${MANAGE}
- **Manage Capacity**: ${MANAGE} (boosters and storage are bought in the dashboard only)
`
  );
  assert.equal(/CDN\*\*|null|undefined/.test(text.split('#### Capacity')[1]), false);
});

test('snapshot: BYO account, quota and purge on the customer CDN', async () => {
  const text = await quotaText({
    ...base,
    capacity: {
      period_end: null,
      storage: { limit_bytes: 20 * GiB, used_bytes: 1 * GiB, base_bytes: 20 * GiB, addon_blocks: 0 },
      cdn: { limit_bytes: 100 * GiB, used_bytes: 0, status: 'ok' },
      booster: { active: true, wp_quota_bytes: 0, api_transforms: null, cdn_bytes: 0, next_expiry: null },
      lapse: null,
      manage_url: MANAGE,
    },
  });
  assert.equal(
    text,
    HEADER +
      `
#### Capacity
- **Storage**: 1.00 GB / 20.00 GB (plan 20.00 GB + 0 add-on block(s) of 10 GB)
- **CDN**: 0.0 KB / 100.00 GB (status \`ok\`)
- **Boosters**: active
  - WordPress quota: 0.0 KB
  - CDN bandwidth: 0.0 KB
- **Manage Capacity**: ${MANAGE} (boosters and storage are bought in the dashboard only)
`
  );

  respond = () => ({ status: 202, body: { message: 'Purge job enqueued successfully', delivery_modes: ['byo'] } });
  const purge = await handlePurge({ purgeType: 'all' });
  assert.equal(
    purge.content[0].text,
    `### 🚀 SmallPict CDN Cache Purged
- **Status**: \`success\`
- **Scope**: all files
- **Message**: Purge job enqueued successfully
- **CDN**: sent to your own CDN (BYO delivery); it purges there, not on smallPict's CDN
`
  );
});

test('managed purge has no BYO line', async () => {
  respond = () => ({ status: 202, body: { message: 'Purge job enqueued successfully', delivery_modes: ['managed'] } });
  const purge = await handlePurge({ purgeType: 'all' });
  assert.equal(purge.content[0].text.includes('BYO'), false);
});

test('snapshot: sandbox key, inactive booster with 0 and no storage', async () => {
  const text = await quotaText({
    ...base,
    plan: 'sandbox',
    capacity: {
      period_end: null,
      storage: null,
      cdn: null,
      booster: { active: false, wp_quota_bytes: null, api_transforms: 0, cdn_bytes: null, next_expiry: null },
      lapse: null,
      manage_url: MANAGE,
    },
  });
  assert.equal(
    text,
    HEADER.replace('`PRO`', '`SANDBOX`') +
      `
#### Capacity
- **Boosters**: paused (kept, usable again with an active paid subscription)
  - API transforms: 0
- **Manage Capacity**: ${MANAGE} (boosters and storage are bought in the dashboard only)
`
  );
});

test('older server without capacity, and capacity null: no capacity section', async () => {
  assert.equal(await quotaText(base), HEADER);
  assert.equal(await quotaText({ ...base, capacity: null }), HEADER);
});

const image = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'smallpict-mcp-')), 'photo.jpg');
await fs.writeFile(image, Buffer.from('fake-jpeg'));

test('optimize 402 shows the reason and upgrade_url, without credentials', async () => {
  calls = [];
  respond = () => ({
    status: 402,
    body: { error: { code: 'QUOTA_EXCEEDED', message: 'Monthly quota exceeded', details: { upgrade_url: 'https://smallpict.app/dashboard/billing#boosters' } } },
  });
  const res = await handleOptimize({ filePath: image });
  assert.equal(calls.length, 1);
  assert.equal(res.isError, true);
  assert.equal(
    res.content[0].text,
    'Quota or storage limit reached: Monthly quota exceeded\nAdd a booster, storage or a higher plan at https://smallpict.app/dashboard/billing#boosters'
  );
  assert.equal(res.content[0].text.includes(API_KEY) || res.content[0].text.includes(SECRET), false);
});

test('optimize 402 account_read_only shows the deletion date', async () => {
  respond = () => ({
    status: 402,
    body: {
      error: {
        code: 'account_read_only',
        message: 'The account is read-only',
        details: { delete_after: '2027-01-15T00:00:00Z', upgrade_url: 'https://smallpict.app/dashboard/billing' },
      },
    },
  });
  const res = await handleOptimize({ filePath: image });
  assert.match(res.content[0].text, /managed files are deleted after 2027-01-15T00:00:00Z/);
  assert.match(res.content[0].text, /at https:\/\/smallpict\.app\/dashboard\/billing$/);
});

test('purge 409 capacity error shows the code and upgrade_url', async () => {
  respond = () => ({
    status: 409,
    body: { error: { code: 'subscription_not_active', message: 'No active subscription', details: { upgrade_url: 'https://smallpict.app/dashboard/billing' } } },
  });
  const res = await handlePurge({ purgeType: 'all' });
  assert.equal(res.isError, true);
  assert.equal(
    res.content[0].text,
    'Capacity conflict (`subscription_not_active`): No active subscription\nAdd a booster, storage or a higher plan at https://smallpict.app/dashboard/billing'
  );
});

test('402 without upgrade_url points to the dashboard without a link', async () => {
  respond = () => ({ status: 402, body: { error: { code: 'QUOTA_EXCEEDED', message: 'Payload too large for plan' } } });
  const res = await handleOptimize({ filePath: image });
  assert.match(res.content[0].text, /in the SmallPict dashboard\.$/);
});
