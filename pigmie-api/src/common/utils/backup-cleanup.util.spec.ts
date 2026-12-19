import { cancelFailedBackup } from './backup-cleanup.util';
describe('Failed backup cancellation', () => {
  afterEach(() => jest.useRealTimers());
  it('does not mistake abort acknowledgement for remote object absence', async () => {
    expect(await cancelFailedBackup(() => Promise.resolve())).toEqual({
      abortAcknowledged: true,
      remoteObjectState: 'requires-review',
    });
  });
  it('bounds hanging abort without claiming remote state', async () => {
    jest.useFakeTimers();
    const result = cancelFailedBackup(() => new Promise(() => {}));
    await jest.advanceTimersByTimeAsync(10_000);
    expect(await result).toEqual({
      abortAcknowledged: false,
      remoteObjectState: 'requires-review',
    });
  });
  it('keeps provider rejection private and preserves uncertainty', async () => {
    expect(
      await cancelFailedBackup(() =>
        Promise.reject(new Error('SYNTHETIC_PRIVATE_DIAGNOSTIC')),
      ),
    ).toEqual({
      abortAcknowledged: false,
      remoteObjectState: 'requires-review',
    });
  });
  it('consumes late rejection after timeout without retrying', async () => {
    jest.useFakeTimers();
    let reject: (reason: Error) => void = () => undefined;
    const abort = jest.fn(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    );
    const result = cancelFailedBackup(abort);
    await jest.advanceTimersByTimeAsync(10_000);
    expect((await result).abortAcknowledged).toBe(false);
    reject(new Error('Synthetic late failure'));
    await Promise.resolve();
    expect(abort).toHaveBeenCalledTimes(1);
  });
});
