import { SmallPictError } from '@smallpict/sdk';

/**
 * Turns a 402/409 capacity error into a tool error with the reason and the dashboard link
 * the server sent (`upgrade_url`). Capacity is bought only in the dashboard (D-25), so the
 * link is shown, never opened. Returns `null` for any other error.
 */
export function capacityErrorResult(err: unknown) {
  if (!(err instanceof SmallPictError) || (err.status !== 402 && err.status !== 409)) {
    return null;
  }
  const deleteAfter = err.details?.delete_after;
  const lines = [
    err.status === 402 ? `Quota or storage limit reached: ${err.message}` : `Capacity conflict (\`${err.code}\`): ${err.message}`,
  ];
  if (typeof deleteAfter === 'string') {
    lines.push(`The account is read-only until it is paid; managed files are deleted after ${deleteAfter}.`);
  }
  lines.push(
    err.upgradeUrl
      ? `Add a booster, storage or a higher plan at ${err.upgradeUrl}`
      : 'Add a booster, storage or a higher plan in the SmallPict dashboard.'
  );
  return { isError: true, content: [{ type: 'text' as const, text: lines.join('\n') }] };
}
