/** SDK abort acknowledgement cannot establish remote upload quiescence.
 * Preserve encrypted candidates for review instead of racing their deletion. */
export async function cancelFailedBackup(
  abortUpload: () => Promise<unknown>,
  timeoutMs = 10_000,
): Promise<{
  abortAcknowledged: boolean;
  remoteObjectState: 'requires-review';
}> {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 60_000)
    throw new Error('Invalid backup cleanup timeout');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const abortAcknowledged = await Promise.race([
      Promise.resolve()
        .then(abortUpload)
        .then(
          () => true,
          () => false,
        ),
      new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
    return { abortAcknowledged, remoteObjectState: 'requires-review' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
