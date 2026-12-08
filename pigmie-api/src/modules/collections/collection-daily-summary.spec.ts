import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CollectionsService } from './collections.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import type { StaffUser } from '../../common/types/request-user.type';

const actor: StaffUser = {
  type: 'staff',
  id: 'agent',
  organizationId: 'org',
  role: 'agent',
  branchId: null,
};
function harness() {
  const findMany = jest.fn().mockResolvedValue([]);
  const tenant = {
    run: (_org: string, fn: (tx: unknown) => Promise<unknown>) =>
      fn({ loan: { findMany } }),
  };
  return {
    findMany,
    service: new CollectionsService(
      tenant as unknown as TenantPrismaService,
      {} as PrismaService,
      {} as EmailService,
    ),
  };
}
describe('Daily collection payment coverage', () => {
  it('retains current assignment scope for both unpaid and completed-payment paths', async () => {
    const { service, findMany } = harness();
    await service.getDueToday('org', actor, '2026-10-15');
    const query = (
      findMany.mock.calls[0] as unknown[]
    )[0] as Prisma.LoanFindManyArgs;
    expect(query.where?.organizationId).toBe('org');
    expect(query.where?.assignedAgentId).toBe('agent');
    expect(query.where?.status).toBeUndefined();
    expect(query.where?.OR).toEqual([
      {
        status: { in: ['active', 'defaulted'] },
        schedule: {
          some: {
            dueDate: { lte: new Date('2026-10-15') },
            status: { in: ['pending', 'partially_paid', 'overdue'] },
          },
        },
      },
      {
        collections: {
          some: {
            collectionDate: new Date('2026-10-15'),
            status: { in: ['recorded', 'verified'] },
            collectedById: 'agent',
          },
        },
      },
    ]);
    expect(query.include?.collections).toEqual({
      where: {
        collectionDate: new Date('2026-10-15'),
        status: { in: ['recorded', 'verified'] },
        collectedById: 'agent',
      },
    });
  });
  it('reports partial and completed payments exactly, without inventing a visit on unpaid loans', async () => {
    const { service, findMany } = harness();
    const row = {
      id: 'loan',
      loanCode: 'synthetic',
      customer: { fullName: 'Synthetic' },
      installmentAmount: new Prisma.Decimal('532.55'),
    };
    findMany.mockResolvedValue([
      {
        ...row,
        schedule: [
          {
            id: 'due',
            installmentNumber: 1,
            dueDate: new Date('2026-10-15'),
            dueAmount: new Prisma.Decimal('532.55'),
            paidAmount: new Prisma.Decimal('500'),
            status: 'partially_paid',
          },
        ],
        collections: [{ amount: new Prisma.Decimal('500') }],
      },
      {
        ...row,
        id: 'completed',
        schedule: [],
        collections: [
          { amount: new Prisma.Decimal('104.68') },
          { amount: new Prisma.Decimal('0.10') },
          { amount: new Prisma.Decimal('0.20') },
        ],
      },
      { ...row, id: 'unpaid', schedule: [], collections: [] },
    ]);
    const rows = await service.getDueToday('org', actor, '2026-10-15');
    expect(rows[0]).toMatchObject({
      totalRemaining: 32.55,
      collectedToday: 500,
      visitedToday: true,
    });
    expect(rows[1]).toMatchObject({
      totalRemaining: 0,
      collectedToday: 104.98,
      visitedToday: true,
    });
    expect(rows[2]).toMatchObject({ collectedToday: 0, visitedToday: false });
  });
  it('queries the selected day, independently from the recording business date', async () => {
    const { service, findMany } = harness();
    await service.getDueToday('org', actor, '2026-10-16');
    const query = (
      findMany.mock.calls[0] as unknown[]
    )[0] as Prisma.LoanFindManyArgs;
    expect(query.include?.collections).toEqual({
      where: {
        collectionDate: new Date('2026-10-16'),
        status: { in: ['recorded', 'verified'] },
        collectedById: 'agent',
      },
    });
  });
  it('keeps manager branch scope around both paths', async () => {
    const { service, findMany } = harness();
    await service.getDueToday(
      'org',
      { ...actor, role: 'branch_manager', branchId: 'branch' },
      '2026-10-15',
    );
    const query = (
      findMany.mock.calls[0] as unknown[]
    )[0] as Prisma.LoanFindManyArgs;
    expect(query.where).toMatchObject({
      organizationId: 'org',
      customer: { branchId: 'branch' },
    });
  });
  it.each([
    { ...actor, organizationId: 'other' },
    { ...actor, role: 'branch_manager' as const },
  ])('blocks foreign tenant or missing branch scope', async (user) => {
    const { service, findMany } = harness();
    await expect(service.getDueToday('org', user)).rejects.toThrow(
      'Scoped staff',
    );
    expect(findMany).not.toHaveBeenCalled();
  });
  it.each(['2026-02-30', '2026-10-15T00:00:00Z', 'bad-date'])(
    'rejects invalid calendar date %s before running query',
    async (badDate) => {
      const { service, findMany } = harness();
      await expect(service.getDueToday('org', actor, badDate)).rejects.toThrow(
        BadRequestException,
      );
      expect(findMany).not.toHaveBeenCalled();
    },
  );
});
