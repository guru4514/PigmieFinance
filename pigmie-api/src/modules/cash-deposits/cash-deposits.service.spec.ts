import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CashDepositsService } from './cash-deposits.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { PrismaService } from '../../prisma/prisma.service';
import { StaffUser } from '../../common/types/request-user.type';

const agent: StaffUser = {
  type: 'staff',
  id: 'agent',
  organizationId: 'org',
  role: 'agent',
  branchId: 'branch-a',
};
function harness() {
  const actor = { id: agent.id, role: agent.role, branchId: agent.branchId };
  const tx = {
    auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit' }) },
    $queryRaw: jest.fn().mockResolvedValue([]),
    staff: {
      findFirst: jest.fn().mockResolvedValue(actor),
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: agent.id, fullName: 'Synthetic', isActive: true },
        ]),
    },
    cashDeposit: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: 'deposit', agentId: agent.id, notes: null }),
      update: jest.fn().mockResolvedValue({ id: 'deposit' }),
      aggregate: jest
        .fn()
        .mockResolvedValue({ _sum: { amount: new Prisma.Decimal(10) } }),
      groupBy: jest
        .fn<
          Promise<
            {
              agentId: string;
              status?: 'pending' | 'verified' | 'discrepancy';
              _sum: { amount: Prisma.Decimal | null };
            }[]
          >,
          [{ where: Prisma.CashDepositWhereInput }]
        >()
        .mockResolvedValue([]),
    },
    collection: {
      groupBy: jest
        .fn<
          Promise<
            { collectedById: string; _sum: { amount: Prisma.Decimal | null } }[]
          >,
          [{ where: Prisma.CollectionWhereInput }]
        >()
        .mockResolvedValue([]),
      aggregate: jest
        .fn<
          Promise<{ _sum: { amount: Prisma.Decimal } }>,
          [{ where: Prisma.CollectionWhereInput; _sum: { amount: boolean } }]
        >()
        .mockResolvedValue({ _sum: { amount: new Prisma.Decimal(10) } }),
    },
  };
  const tenant = {
    run: (
      _org: string,
      action: (client: Prisma.TransactionClient) => Promise<unknown>,
    ) => action(tx as unknown as Prisma.TransactionClient),
  };
  return {
    service: new CashDepositsService(
      tenant as unknown as TenantPrismaService,
      {} as PrismaService,
    ),
    tx,
  };
}
describe('Cash deposit scope and verification', () => {
  it('requires independent verification rather than self-approval', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      id: agent.id,
      role: 'org_admin',
      branchId: 'branch-a',
    });
    await expect(
      service.verify('org', 'deposit', agent.id, { status: 'verified' }),
    ).rejects.toThrow(ForbiddenException);
    expect(tx.cashDeposit.update).not.toHaveBeenCalled();
  });
  it('carries prior cash forward even when current period movement is zero', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      id: 'admin',
      role: 'org_admin',
      branchId: 'branch-a',
    });
    tx.collection.groupBy
      .mockResolvedValueOnce([
        { collectedById: agent.id, _sum: { amount: new Prisma.Decimal(10) } },
      ])
      .mockResolvedValueOnce([
        { collectedById: agent.id, _sum: { amount: new Prisma.Decimal(50) } },
      ]);
    tx.cashDeposit.groupBy
      .mockResolvedValueOnce([
        { agentId: agent.id, _sum: { amount: new Prisma.Decimal(10) } },
      ])
      .mockResolvedValueOnce([
        { agentId: agent.id, _sum: { amount: new Prisma.Decimal(20) } },
      ]);
    const [row] = await service.getReconciliation(
      'org',
      '2026-01-01',
      '2026-01-31',
      { ...agent, role: 'org_admin' },
    );
    expect(row).toEqual(
      expect.objectContaining({
        difference: 0,
        openingBalance: 30,
        closingBalance: 30,
        status: 'discrepancy',
        basis: 'current_record_status_by_business_date',
      }),
    );
  });
  it('fails verification when required transactional audit persistence fails', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      id: 'admin',
      role: 'org_admin',
      branchId: 'branch-a',
    });
    tx.auditLog.create.mockRejectedValue(new Error('Synthetic audit failure'));
    await expect(
      service.verify('org', 'deposit', 'admin', { status: 'verified' }),
    ).rejects.toThrow('Synthetic audit failure');
  });
  it('overrides a forged agent list filter with the authenticated owner', async () => {
    const { service, tx } = harness();
    await service.findAll('org', { agentId: 'foreign' }, agent);
    expect(tx.cashDeposit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: 'org', agentId: agent.id },
      }),
    );
  });
  it('constrains manager lists to the current branch', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      id: 'manager',
      role: 'branch_manager',
      branchId: 'branch-a',
    });
    await service.findAll('org', {}, { ...agent, role: 'branch_manager' });
    expect(tx.cashDeposit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId: 'org',
          agent: { organizationId: 'org', branchId: 'branch-a' },
        },
      }),
    );
  });
  it('denies a manager without a branch before reading deposits', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      id: 'manager',
      role: 'branch_manager',
      branchId: null,
    });
    await expect(
      service.findAll('org', {}, { ...agent, role: 'branch_manager' }),
    ).rejects.toThrow(ForbiddenException);
    expect(tx.cashDeposit.findMany).not.toHaveBeenCalled();
  });
  it('denies a manager verification for a deposit from another branch', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst
      .mockResolvedValueOnce({
        id: 'manager',
        role: 'branch_manager',
        branchId: 'branch-a',
      })
      .mockResolvedValueOnce({
        id: agent.id,
        role: 'agent',
        branchId: 'branch-b',
      });
    await expect(
      service.verify('org', 'deposit', 'manager', { status: 'verified' }),
    ).rejects.toThrow(NotFoundException);
    expect(tx.cashDeposit.update).not.toHaveBeenCalled();
  });
  it('locks verification and only updates a pending tenant record', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      id: 'manager',
      role: 'branch_manager',
      branchId: 'branch-a',
    });
    await service.verify('org', 'deposit', 'manager', { status: 'verified' });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(3);
    expect(tx.cashDeposit.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'deposit', organizationId: 'org', status: 'pending' },
      }),
    );
  });
  it('rejects a second verification without another update', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      id: 'admin',
      role: 'org_admin',
      branchId: null,
    });
    tx.cashDeposit.findFirst.mockResolvedValue(null);
    await expect(
      service.verify('org', 'deposit', 'admin', { status: 'verified' }),
    ).rejects.toThrow(NotFoundException);
    expect(tx.cashDeposit.update).not.toHaveBeenCalled();
  });
  it('limits reconciliation to branch agents and cash payments', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      id: 'manager',
      role: 'branch_manager',
      branchId: 'branch-a',
    });
    const result = await service.getReconciliation(
      'org',
      '2026-01-01',
      '2026-01-31',
      { ...agent, role: 'branch_manager' },
    );
    expect(tx.staff.findMany).toHaveBeenCalledWith({
      where: {
        organizationId: 'org',
        OR: [
          { role: 'agent' },
          {
            collections: {
              some: { organizationId: 'org', collectionMethod: 'cash' },
            },
          },
          { cashDeposits: { some: { organizationId: 'org' } } },
        ],
        branchId: 'branch-a',
      },
      select: { id: true, fullName: true, isActive: true },
      orderBy: { id: 'asc' },
    });
    expect(tx.collection.groupBy.mock.calls[0][0].where.collectionMethod).toBe(
      'cash',
    );
    expect(result[0].status).toBe('balanced');
  });

  it('explains partial handovers, unverified balances and dated reversals without subtracting them twice', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      id: 'admin',
      role: 'org_admin',
      branchId: null,
    });
    tx.staff.findMany.mockResolvedValue([
      { id: agent.id, fullName: 'Inactive collector', isActive: false },
    ]);
    for (const amount of ['40.25', '100.10', '5.25', '20.00'])
      tx.collection.groupBy.mockResolvedValueOnce([
        {
          collectedById: agent.id,
          _sum: { amount: new Prisma.Decimal(amount) },
        },
      ]);
    for (const amount of ['25.00', '70.00'])
      tx.cashDeposit.groupBy.mockResolvedValueOnce([
        { agentId: agent.id, _sum: { amount: new Prisma.Decimal(amount) } },
      ]);
    tx.cashDeposit.groupBy.mockResolvedValueOnce([
      {
        agentId: agent.id,
        status: 'pending',
        _sum: { amount: new Prisma.Decimal('15.50') },
      },
      {
        agentId: agent.id,
        status: 'discrepancy',
        _sum: { amount: new Prisma.Decimal('8.75') },
      },
    ]);
    const [row] = await service.getReconciliation(
      'org',
      '2026-01-01',
      '2026-01-31',
      { ...agent, role: 'org_admin' },
    );
    expect(row).toEqual(
      expect.objectContaining({
        isActive: false,
        openingBalance: 30.1,
        totalCollected: 40.25,
        totalDeposited: 25,
        difference: 15.25,
        closingBalance: 45.35,
        pendingHandoverBalance: 15.5,
        disputedHandoverBalance: 8.75,
        totalReversed: 5.25,
        reversalsRecordedInPeriod: 20,
        status: 'discrepancy',
      }),
    );
    expect(tx.collection.groupBy.mock.calls[3][0].where.reversedAt).toEqual({
      gte: new Date('2025-12-31T18:30:00.000Z'),
      lt: new Date('2026-01-31T18:30:00.000Z'),
    });
    expect(tx.cashDeposit.groupBy.mock.calls[2][0].where).toEqual(
      expect.objectContaining({
        depositDate: { lt: new Date('2026-02-01T00:00:00.000Z') },
        status: { in: ['pending', 'discrepancy'] },
      }),
    );
    for (const call of tx.collection.groupBy.mock.calls)
      expect(call[0].where).toEqual(
        expect.objectContaining({
          organizationId: 'org',
          collectedById: { in: [agent.id] },
          collectionMethod: 'cash',
        }),
      );
  });

  it('retains a negative balance when a prior receipt was reversed after a verified handover', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      id: 'admin',
      role: 'org_admin',
      branchId: null,
    });
    tx.cashDeposit.groupBy
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { agentId: agent.id, _sum: { amount: new Prisma.Decimal(50) } },
      ]);
    tx.collection.groupBy
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { collectedById: agent.id, _sum: { amount: new Prisma.Decimal(50) } },
      ]);
    const [row] = await service.getReconciliation(
      'org',
      '2026-01-01',
      '2026-01-31',
      { ...agent, role: 'org_admin' },
    );
    expect(row).toEqual(
      expect.objectContaining({
        openingBalance: -50,
        closingBalance: -50,
        reversalsRecordedInPeriod: 50,
        status: 'discrepancy',
      }),
    );
  });

  it('does not query financial populations when no staff are in scope', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      id: 'admin',
      role: 'org_admin',
      branchId: null,
    });
    tx.staff.findMany.mockResolvedValue([]);
    await expect(
      service.getReconciliation('org', '2026-01-01', '2026-01-31', {
        ...agent,
        role: 'org_admin',
      }),
    ).resolves.toEqual([]);
    expect(tx.collection.groupBy).not.toHaveBeenCalled();
    expect(tx.cashDeposit.groupBy).not.toHaveBeenCalled();
  });

  it('rejects invalid aggregated money rather than presenting a plausible balance', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({
      id: 'admin',
      role: 'org_admin',
      branchId: null,
    });
    tx.collection.groupBy.mockResolvedValueOnce([
      { collectedById: agent.id, _sum: { amount: new Prisma.Decimal(-1) } },
    ]);
    await expect(
      service.getReconciliation('org', '2026-01-01', '2026-01-31', {
        ...agent,
        role: 'org_admin',
      }),
    ).rejects.toThrow('Cash balances require reconciliation');
  });

  it('denies demoted or inactive report callers before reading any financial data', async () => {
    const { service, tx } = harness();
    for (const current of [
      null,
      { id: agent.id, role: 'agent', branchId: 'branch-a' },
    ]) {
      tx.staff.findFirst.mockResolvedValue(current);
      await expect(
        service.getReconciliation('org', '2026-01-01', '2026-01-31', {
          ...agent,
          role: 'org_admin',
        }),
      ).rejects.toThrow(ForbiddenException);
    }
    expect(tx.collection.groupBy).not.toHaveBeenCalled();
    expect(tx.cashDeposit.groupBy).not.toHaveBeenCalled();
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
  });

  it('bounds findAll pagination with default 50, max 100, and deterministic ordering', async () => {
    const { service, tx } = harness();
    await service.findAll('org', {}, agent);
    expect(tx.cashDeposit.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        skip: 0,
        take: 50,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    );

    await service.findAll(
      'org',
      { page: 2, limit: 500 } as unknown as Parameters<
        CashDepositsService['findAll']
      >[1],
      agent,
    );
    expect(tx.cashDeposit.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        skip: 100,
        take: 100,
      }),
    );
  });
});
