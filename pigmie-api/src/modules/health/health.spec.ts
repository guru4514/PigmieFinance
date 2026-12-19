import { HealthService } from './health.service';
import { HealthController } from './health.controller';
import { PrismaService } from '../../prisma/prisma.service';
import { ServiceUnavailableException } from '@nestjs/common';

describe('Operational health boundary', () => {
  it('liveness does not depend on database readiness', () => {
    const checkHealth = jest
      .fn()
      .mockRejectedValue(new Error('Synthetic credential-bearing failure'));
    expect(
      new HealthController({
        checkHealth,
      } as unknown as HealthService).getLiveness(),
    ).toEqual({ status: 'ok' });
    expect(checkHealth).not.toHaveBeenCalled();
  });
  it('sanitizes database failures even without a global exception filter', async () => {
    const controller = new HealthController({
      checkHealth: jest
        .fn()
        .mockRejectedValue(new Error('Synthetic private diagnostic')),
    } as unknown as HealthService);
    try {
      await controller.getHealth();
      throw new Error('Expected readiness failure');
    } catch (error) {
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as ServiceUnavailableException).getResponse()).toEqual({
        status: 'unavailable',
      });
    }
  });
  it('coalesces overlapping probes, then allows a fresh recovery check', async () => {
    let finish: () => void = () => undefined;
    const transaction = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const service = new HealthService({
      $transaction: transaction,
    } as unknown as PrismaService);
    const first = service.checkHealth();
    const second = service.checkHealth();
    expect(transaction).toHaveBeenCalledTimes(1);
    finish();
    expect(await first).toEqual({ status: 'ok' });
    expect(await second).toEqual({ status: 'ok' });
    await service.checkHealth();
    expect(transaction).toHaveBeenCalledTimes(2);
  });
  it('does not strand a failed probe and bounds each read-only transaction', async () => {
    const tx = { $executeRaw: jest.fn(), $queryRaw: jest.fn() };
    const transaction = jest
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic database outage'))
      .mockImplementation((fn: (tx: unknown) => Promise<void>) => fn(tx));
    const service = new HealthService({
      $transaction: transaction,
    } as unknown as PrismaService);
    await expect(service.checkHealth()).rejects.toThrow(
      'Synthetic database outage',
    );
    expect(await service.checkHealth()).toEqual({ status: 'ok' });
    expect((transaction.mock.calls[1] as unknown[])[1]).toEqual({
      maxWait: 1000,
      timeout: 3000,
    });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
