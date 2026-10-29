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

const { resolveMode, handleOptimize, optimizeSchema } = await import('../src/tools/optimize.js');
const { z } = await import('zod');

const image = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'smallpict-mcp-')), 'photo.jpg');
await fs.writeFile(image, Buffer.from('fake-jpeg'));

function okJob(status: Record<string, unknown>) {
  return (call: Call) =>
    call.method === 'POST'
      ? { status: 200, body: { job_id: 'job-1', status: 'completed', url: '', original_size: 1000, compressed_size: 400 } }
      : { status: 200, body: { job_id: 'job-1', status: 'completed', ...status } };
}

test('resolveMode maps the deprecated lossless flag', () => {
  assert.equal(resolveMode(undefined, undefined), 'lossy');
  assert.equal(resolveMode(undefined, false), 'lossy');
  assert.equal(resolveMode(undefined, true), 'lossless');
  assert.equal(resolveMode('extreme', undefined), 'extreme');
  assert.equal(resolveMode('lossless', true), 'lossless');
  assert.throws(() => resolveMode('lossy', true), /contradicts mode: 'lossy'/);
});

test('lossless: true is sent as mode lossless', async () => {
  calls = [];
  respond = okJob({ mode_applied: 'lossless', quality_applied: 100 });
  await handleOptimize({ filePath: image, lossless: true });
  assert.equal(calls[0].body.options.mode, 'lossless');
  assert.equal('lossless' in calls[0].body.options, false);
});

test('no quality: options.quality is not sent, so the server picks the default for the mode', async () => {
  calls = [];
  respond = okJob({});
  await handleOptimize({ filePath: image, mode: 'extreme' });
  assert.equal(calls[0].body.options.mode, 'extreme');
  assert.equal('quality' in calls[0].body.options, false);
});

test('tool schema leaves quality unset when the caller omits it', () => {
  assert.equal(z.object(optimizeSchema).parse({ filePath: image }).quality, undefined);
});

test('quality set: options.quality is sent', async () => {
  calls = [];
  respond = okJob({});
  await handleOptimize({ filePath: image, mode: 'extreme', quality: 70 });
  assert.equal(calls[0].body.options.quality, 70);
});

test('conflicting mode and lossless fail before any request', async () => {
  calls = [];
  await assert.rejects(handleOptimize({ filePath: image, mode: 'extreme', lossless: true }), /contradicts/);
  assert.equal(calls.length, 0);
});

test('output shows mode_applied and quality_applied from the server, not the input', async () => {
  respond = okJob({ mode_applied: 'lossy', quality_applied: 68 });
  const res = await handleOptimize({ filePath: image, mode: 'lossy', quality: 40 });
  const text = res.content[0].text;
  assert.match(text, /\*\*Mode Applied\*\*: `lossy`/);
  assert.match(text, /\*\*Quality Applied\*\*: `68`/);
});

test('output says not reported when the server has no applied fields yet', async () => {
  respond = okJob({ status: 'processing' });
  const res = await handleOptimize({ filePath: image, mode: 'extreme' });
  assert.match(res.content[0].text, /\*\*Mode Applied\*\*: not reported yet/);
});

test('403 mode_not_in_plan is a readable error with allowed_modes and no credentials', async () => {
  respond = () => ({
    status: 403,
    body: { error: { code: 'mode_not_in_plan', message: 'mode not in plan', details: { allowed_modes: ['lossy', 'extreme'] } } },
  });
  const res = await handleOptimize({ filePath: image, mode: 'lossless' });
  assert.equal(res.isError, true);
  const text = res.content[0].text;
  assert.match(text, /Mode `lossless` is not included/);
  assert.match(text, /Allowed modes: `lossy`, `extreme`/);
  assert.equal(text.includes(API_KEY) || text.includes(SECRET), false);
});

test('folder is sent as options.folder and the stored folder is shown', async () => {
  calls = [];
  respond = (call) =>
    call.method === 'POST'
      ? { status: 200, body: { job_id: 'job-2', status: 'completed', url: '', original_size: 1000, compressed_size: 400, folder: 'blog/2026' } }
      : { status: 200, body: { job_id: 'job-2', status: 'completed' } };
  const res = await handleOptimize({ filePath: image, folder: 'Blog/2026' });
  assert.equal(calls[0].body.options.folder, 'Blog/2026');
  assert.match(res.content[0].text, /\*\*Folder\*\*: `blog\/2026`/);
});

test('no folder: options.folder is not sent', async () => {
  calls = [];
  respond = okJob({});
  const res = await handleOptimize({ filePath: image });
  assert.equal('folder' in calls[0].body.options, false);
  assert.match(res.content[0].text, /\*\*Folder\*\*: none/);
});

test('a malformed folder fails before any request', async () => {
  calls = [];
  await assert.rejects(handleOptimize({ filePath: image, folder: 'a/../b' }));
  assert.equal(calls.length, 0);
});

const { handlePurge } = await import('../src/tools/purge.js');

test('folder purge sends purge_type folder with the folder', async () => {
  calls = [];
  respond = () => ({ status: 202, body: { message: 'Purge job enqueued successfully' } });
  const res = await handlePurge({ purgeType: 'folder', folder: 'blog' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.purge_type, 'folder');
  assert.equal(calls[0].body.folder, 'blog');
  assert.match(res.content[0].text, /\*\*Scope\*\*: folder `blog`/);
});

test('url purge without urls fails before any request', async () => {
  calls = [];
  await assert.rejects(handlePurge({ purgeType: 'url' }), /urls is required/);
  assert.equal(calls.length, 0);
});

test('429 purge_rate_limited is one request and a readable error without credentials', async () => {
  calls = [];
  respond = () => ({ status: 429, body: { error: { code: 'purge_rate_limited', message: 'Folder purges are limited to 10 per hour.' } } });
  const res = await handlePurge({ purgeType: 'folder', folder: 'blog' });
  assert.equal(calls.length, 1);
  assert.equal(res.isError, true);
  const text = res.content[0].text;
  assert.match(text, /hourly limit for `folder` purges/);
  assert.equal(text.includes(API_KEY) || text.includes(SECRET), false);
});
