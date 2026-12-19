import { OperationJobService } from './operation-job.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('Durable operational run evidence', () => {
  it('persists start before work and records partial failure instead of success', async () => {
    const writes: unknown[][] = [];
    const write = jest.fn().mockImplementation((...args: unknown[]) => {
      writes.push(args);
      return Promise.resolve(1);
    });
    const service = new OperationJobService({
      $executeRaw: write,
    } as unknown as PrismaService);
    expect(
      await service.run('overdue_installments', () => {
        expect(writes).toHaveLength(1);
        return Promise.resolve({ processed: 2, failed: 1 });
      }),
    ).toEqual({ processed: 2, failed: 1 });
    expect(writes).toHaveLength(2);
    expect(writes[1].slice(1)).toEqual([
      writes[0][1],
      'overdue_installments',
      'failed',
      2,
      1,
    ]);
  });
  it('never runs work if start evidence cannot commit', async () => {
    const service = new OperationJobService({
      $executeRaw: jest
        .fn()
        .mockRejectedValue(new Error('Synthetic private driver diagnostic')),
    } as unknown as PrismaService);
    const action = jest.fn();
    await expect(service.run('overdue_installments', action)).rejects.toThrow(
      'Operational job evidence is unavailable',
    );
    expect(action).not.toHaveBeenCalled();
  });
  it('records thrown operation failure with sanitized diagnostics', async () => {
    const write = jest.fn().mockResolvedValue(1);
    const service = new OperationJobService({
      $executeRaw: write,
    } as unknown as PrismaService);
    await expect(
      service.run('overdue_installments', () =>
        Promise.reject(new Error('Synthetic secret')),
      ),
    ).rejects.toThrow('Scheduled operation failed');
    const args = write.mock.calls[1] as unknown[];
    expect(args.slice(2)).toEqual(['overdue_installments', 'failed', 0, 1]);
  });
  it('does not rerun work or fabricate completion after completion persistence fails', async () => {
    const write = jest
      .fn()
      .mockResolvedValueOnce(1)
      .mockRejectedValueOnce(new Error('Synthetic connection loss'));
    const service = new OperationJobService({
      $executeRaw: write,
    } as unknown as PrismaService);
    const action = jest.fn().mockResolvedValue({ processed: 1, failed: 0 });
    await expect(service.run('overdue_installments', action)).rejects.toThrow(
      'Operational job completion is unconfirmed',
    );
    expect(action).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(2);
  });
  it('uses independent identifiers for overlapping runs', async () => {
    const write = jest.fn().mockResolvedValue(1);
    const service = new OperationJobService({
      $executeRaw: write,
    } as unknown as PrismaService);
    await Promise.all([
      service.run('overdue_installments', () =>
        Promise.resolve({ processed: 0, failed: 0 }),
      ),
      service.run('overdue_installments', () =>
        Promise.resolve({ processed: 0, failed: 0 }),
      ),
    ]);
    const first = (write.mock.calls[0] as unknown[])[1];
    const second = (write.mock.calls[1] as unknown[])[1];
    expect(first).not.toBe(second);
  });
});
