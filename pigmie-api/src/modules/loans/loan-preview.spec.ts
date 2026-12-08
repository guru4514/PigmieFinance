import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Loan, LoanProduct, Prisma } from '@prisma/client';
import { LoansService } from './loans.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { EmailService } from '../email/email.service';
import { generateSchedule } from './utils/schedule-generator.util';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PreviewLoanDto, CreateLoanDto } from './dto/create-loan.dto';

const decimal = (value: number) => new Prisma.Decimal(value);
const input = {
  customerId: 'customer',
  loanProductId: 'product',
  principalAmount: 100.01,
  tenure: 3,
  estimatedStartDate: '2026-01-31',
};
function harness() {
  const product: LoanProduct = {
    id: 'product',
    organizationId: 'org',
    name: 'Synthetic',
    interestType: 'flat',
    interestRateAnnual: decimal(12.345),
    collectionFrequency: 'monthly',
    minAmount: decimal(0.01),
    maxAmount: decimal(9999999999.99),
    minTenure: 1,
    maxTenure: 10000,
    lateFeeType: 'flat',
    lateFeeValue: decimal(0),
    processingFee: decimal(0),
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  let saved: Loan | null = null;
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    staff: {
      findFirst: jest
        .fn<
          Promise<{ id: string; role: string; branchId: string | null } | null>,
          [unknown]
        >()
        .mockResolvedValue({
          id: 'staff',
          role: 'org_admin',
          branchId: 'branch',
        }),
    },
    loanProduct: { findFirstOrThrow: jest.fn().mockResolvedValue(product) },
    customer: {
      findFirstOrThrow: jest
        .fn<
          Promise<{ id: string; assignedAgentId: string | null }>,
          [{ where: Prisma.CustomerWhereInput }]
        >()
        .mockResolvedValue({ id: 'customer', assignedAgentId: null }),
    },
    loan: {
      create: jest
        .fn()
        .mockImplementation(
          ({ data }: { data: Prisma.LoanUncheckedCreateInput }) => {
            saved = {
              ...data,
              id: 'loan',
              startDate: null,
              totalCollected: decimal(0),
            } as unknown as Loan;
            return Promise.resolve(saved);
          },
        ),
      findFirstOrThrow: jest.fn().mockImplementation(() =>
        Promise.resolve({
          ...saved,
          customer: { email: null },
          loanProduct: product,
        }),
      ),
      update: jest
        .fn()
        .mockImplementation(({ data }: { data: Prisma.LoanUpdateInput }) =>
          Promise.resolve({ ...saved, ...data }),
        ),
    },
    loanSchedule: {
      createMany: jest
        .fn<
          Promise<{ count: number }>,
          [{ data: Prisma.LoanScheduleCreateManyInput[] }]
        >()
        .mockResolvedValue({ count: 3 }),
    },
  };
  const notify = jest.fn().mockResolvedValue(undefined);
  const tenant = {
    run: (
      _org: string,
      action: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ) => action(tx as unknown as Prisma.TransactionClient),
  };
  return {
    product,
    tx,
    notify,
    approve: () => {
      if (saved) saved.status = 'approved';
    },
    service: new LoansService(
      tenant as unknown as TenantPrismaService,
      { notify } as unknown as NotificationsService,
      {} as EmailService,
    ),
  };
}

describe('Authoritative loan preview', () => {
  it.each(['daily', 'weekly', 'biweekly', 'monthly'] as const)(
    'matches application/final %s installments, cents, totals and dates for the same inputs',
    async (frequency) => {
      for (const interestType of ['flat', 'reducing_balance'] as const)
        for (const principalAmount of [0.01, 100.01, 12345.67])
          for (const annualRate of [0, 12.345, 999.999])
            for (const tenure of [1, 3, 12, 200]) {
              const h = harness();
              Object.assign(h.product, {
                collectionFrequency: frequency,
                interestType,
                interestRateAnnual: decimal(annualRate),
              });
              const data = { ...input, principalAmount, tenure };
              const preview = await h.service.preview('org', 'staff', data);
              expect(h.tx.loan.create).not.toHaveBeenCalled();
              expect(h.tx.loanSchedule.createMany).not.toHaveBeenCalled();
              expect(h.notify).not.toHaveBeenCalled();
              const expected = generateSchedule({
                principal: principalAmount,
                annualRate,
                tenure,
                frequency,
                interestType,
                startDate: data.estimatedStartDate,
              });
              expect(preview.schedule).toEqual(expected);
              const application = await h.service.create('org', 'staff', {
                ...data,
                previewFingerprint: preview.previewFingerprint,
              });
              expect(application.totalPayable.toFixed(2)).toBe(
                preview.totals.totalPayable,
              );
              expect(application.installmentAmount.toFixed(2)).toBe(
                preview.totals.firstInstallment,
              );
              expect(application.startDate).toBeNull();
              expect(h.tx.loanSchedule.createMany).not.toHaveBeenCalled();
              h.approve();
              const final = await h.service.disburse(
                'org',
                'loan',
                data.estimatedStartDate,
                'staff',
              );
              expect(final.schedule).toEqual(preview.schedule);
              const persisted =
                h.tx.loanSchedule.createMany.mock.calls[0][0].data;
              expect(
                persisted.map((row) => ({
                  installmentNumber: row.installmentNumber,
                  dueDate: (row.dueDate as Date).toISOString().slice(0, 10),
                  principalComponent: Number(row.principalComponent),
                  interestComponent: Number(row.interestComponent),
                  dueAmount: Number(row.dueAmount),
                })),
              ).toEqual(preview.schedule);
              expect(preview.totals.principal).toBe(
                decimal(principalAmount).toFixed(2),
              );
            }
    },
    30000,
  );

  it('shows remainder cents and leap/month-end dates without promising a fixed equal installment', async () => {
    const h = harness();
    h.product.interestRateAnnual = decimal(0);
    const result = await h.service.preview('org', 'staff', {
      ...input,
      estimatedStartDate: '2024-01-31',
    });
    expect(result.schedule.map((row) => row.dueAmount)).toEqual([
      33.34, 33.34, 33.33,
    ]);
    expect(result.schedule.map((row) => row.dueDate)).toEqual([
      '2024-02-29',
      '2024-03-31',
      '2024-04-30',
    ]);
    expect(result.totals.totalPayable).toBe('100.01');
  });

  it('finalizes dates at disbursement using the saved contract after the product changes', async () => {
    const h = harness();
    const preview = await h.service.preview('org', 'staff', input);
    await h.service.create('org', 'staff', {
      ...input,
      previewFingerprint: preview.previewFingerprint,
    });
    h.approve();
    h.product.interestRateAnnual = decimal(80);
    h.product.collectionFrequency = 'daily';
    const final = await h.service.disburse(
      'org',
      'loan',
      '2026-02-28',
      'staff',
    );
    expect(final.schedule.map((row) => row.dueDate)).toEqual([
      '2026-03-28',
      '2026-04-28',
      '2026-05-28',
    ]);
    expect(final.schedule.map((row) => row.dueAmount)).toEqual(
      preview.schedule.map((row) => row.dueAmount),
    );
    expect(final.schedule).not.toEqual(preview.schedule);
  });

  it.each([
    'interestRateAnnual',
    'collectionFrequency',
    'minTenure',
    'maxAmount',
  ] as const)(
    'rejects changed product %s until a fresh preview is reviewed',
    async (field) => {
      const h = harness();
      const preview = await h.service.preview('org', 'staff', input);
      if (field === 'interestRateAnnual')
        h.product.interestRateAnnual = decimal(15);
      if (field === 'collectionFrequency')
        h.product.collectionFrequency = 'weekly';
      if (field === 'minTenure') h.product.minTenure = 2;
      if (field === 'maxAmount') h.product.maxAmount = decimal(500);
      await expect(
        h.service.create('org', 'staff', {
          ...input,
          previewFingerprint: preview.previewFingerprint,
        }),
      ).rejects.toThrow(ConflictException);
      expect(h.tx.loan.create).not.toHaveBeenCalled();
      const refreshed = await h.service.preview('org', 'staff', input);
      expect(refreshed.previewFingerprint).not.toBe(preview.previewFingerprint);
      await expect(
        h.service.create('org', 'staff', {
          ...input,
          previewFingerprint: refreshed.previewFingerprint,
        }),
      ).resolves.toBeDefined();
    },
  );

  it('binds reviewed inputs including customer, principal, count and estimated date', async () => {
    const h = harness();
    const preview = await h.service.preview('org', 'staff', input);
    for (const change of [
      { customerId: 'other' },
      { principalAmount: 110 },
      { tenure: 4 },
      { estimatedStartDate: '2026-02-01' },
    ])
      await expect(
        h.service.create('org', 'staff', {
          ...input,
          ...change,
          previewFingerprint: preview.previewFingerprint,
        }),
      ).rejects.toThrow(ConflictException);
    expect(h.tx.loan.create).not.toHaveBeenCalled();
  });

  it('requires the reviewed date/fingerprint pair while preserving existing unreviewed API callers', async () => {
    const h = harness();
    await expect(h.service.create('org', 'staff', input)).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      h.service.create('org', 'staff', {
        ...input,
        estimatedStartDate: undefined,
        previewFingerprint: '0'.repeat(64),
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      h.service.create('org', 'staff', {
        ...input,
        estimatedStartDate: undefined,
      }),
    ).resolves.toBeDefined();
  });

  it('uses current agent assignment and manager branch checks under actor/customer/product locks', async () => {
    const h = harness();
    for (const role of ['agent', 'branch_manager']) {
      h.tx.staff.findFirst.mockResolvedValue({
        id: 'staff',
        role,
        branchId: 'branch',
      });
      await h.service.preview('org', 'staff', input);
      expect(h.tx.customer.findFirstOrThrow).toHaveBeenLastCalledWith({
        where: {
          id: 'customer',
          organizationId: 'org',
          isActive: true,
          ...(role === 'agent'
            ? { assignedAgentId: 'staff' }
            : { branchId: 'branch' }),
        },
      });
    }
    expect(h.tx.$executeRaw).toHaveBeenCalledTimes(6);
    h.tx.staff.findFirst.mockResolvedValue({
      id: 'staff',
      role: 'accountant',
      branchId: 'branch',
    });
    await expect(h.service.preview('org', 'staff', input)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('fails preview for lost scope or inactive product and never writes a loan', async () => {
    const h = harness();
    h.tx.customer.findFirstOrThrow.mockRejectedValueOnce(
      new NotFoundException(),
    );
    await expect(h.service.preview('org', 'staff', input)).rejects.toThrow(
      NotFoundException,
    );
    h.tx.loanProduct.findFirstOrThrow.mockRejectedValueOnce(
      new NotFoundException(),
    );
    await expect(h.service.preview('org', 'staff', input)).rejects.toThrow(
      NotFoundException,
    );
    expect(h.tx.loan.create).not.toHaveBeenCalled();
  });

  it('retains zero-fee admission and denies inactive or branchless actors', async () => {
    const h = harness();
    h.product.processingFee = decimal(1);
    await expect(h.service.preview('org', 'staff', input)).rejects.toThrow(
      'unsupported fees',
    );
    h.product.processingFee = decimal(0);
    h.tx.staff.findFirst.mockResolvedValue({
      id: 'staff',
      role: 'branch_manager',
      branchId: null,
    });
    await expect(h.service.preview('org', 'staff', input)).rejects.toThrow(
      ForbiddenException,
    );
    h.tx.staff.findFirst.mockResolvedValue(null);
    await expect(h.service.preview('org', 'staff', input)).rejects.toThrow(
      ForbiddenException,
    );
    expect(h.tx.loan.create).not.toHaveBeenCalled();
  });

  it('validates inherited input constraints and rejects client-supplied pricing/date shortcuts', async () => {
    const dto = {
      ...input,
      customerId: '00000000-0000-4000-8000-000000000001',
      loanProductId: '00000000-0000-4000-8000-000000000002',
    };
    expect(await validate(plainToInstance(PreviewLoanDto, dto))).toHaveLength(
      0,
    );
    expect(
      await validate(
        plainToInstance(CreateLoanDto, {
          ...dto,
          previewFingerprint: 'a'.repeat(64),
        }),
      ),
    ).toHaveLength(0);
    for (const change of [
      { principalAmount: 1.001 },
      { tenure: 1.5 },
      { estimatedStartDate: '2026-02-30' },
      { estimatedStartDate: undefined },
      { interestRateAnnual: 0 },
      { totalPayable: 1 },
    ]) {
      expect(
        (
          await validate(
            plainToInstance(PreviewLoanDto, { ...dto, ...change }),
            { whitelist: true, forbidNonWhitelisted: true },
          )
        ).length,
      ).toBeGreaterThan(0);
    }
  });

  it.each([
    { principalAmount: 1.001 },
    { tenure: 1.5 },
    { estimatedStartDate: '2026-02-30' },
    { estimatedStartDate: '2026-01-01T00:00:00Z' },
  ])('rejects invalid preview inputs %j', async (change) => {
    const h = harness();
    await expect(
      h.service.preview('org', 'staff', { ...input, ...change }),
    ).rejects.toThrow(BadRequestException);
    expect(h.tx.loan.create).not.toHaveBeenCalled();
  });

  it('delivers approve and disburse notifications/emails only after commit without rolling back on outages', async () => {
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      let committed = false;
      const sendLoanApproved = jest.fn(() => {
        expect(committed).toBe(true);
        return Promise.reject(new Error('SMTP outage'));
      });
      const sendLoanDisbursed = jest.fn(() => {
        expect(committed).toBe(true);
        return Promise.reject(new Error('SMTP outage'));
      });
      const notify = jest.fn(() => {
        expect(committed).toBe(true);
        return Promise.reject(new Error('Push outage'));
      });
      const tx = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        staff: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'staff',
            role: 'org_admin',
            branchId: null,
          }),
        },
        loan: {
          findFirstOrThrow: jest
            .fn()
            .mockResolvedValueOnce({
              id: 'loan-1',
              loanCode: 'LN-1',
              status: 'pending_approval',
              assignedAgentId: 'agent-1',
              customer: { email: 'cust@example.test', fullName: 'Cust' },
            })
            .mockResolvedValueOnce({
              id: 'loan-1',
              loanCode: 'LN-1',
              status: 'approved',
              assignedAgentId: 'agent-1',
              principalAmount: decimal(100),
              interestType: 'flat',
              interestRateAnnual: decimal(12),
              tenure: 2,
              collectionFrequency: 'monthly',
              financialTerms: null,
              customer: { email: 'cust@example.test', fullName: 'Cust' },
              loanProduct: {},
            }),
          update: jest.fn().mockResolvedValue({ id: 'loan-1' }),
        },
        loanSchedule: {
          createMany: jest.fn().mockResolvedValue({ count: 2 }),
        },
      };
      const service = new LoansService(
        {
          run: async (
            _org: string,
            callback: (client: Prisma.TransactionClient) => Promise<unknown>,
          ) => {
            committed = false;
            const res = await callback(
              tx as unknown as Prisma.TransactionClient,
            );
            committed = true;
            return res;
          },
        } as unknown as TenantPrismaService,
        { notify } as unknown as NotificationsService,
        {
          sendLoanApproved,
          sendLoanDisbursed,
        } as unknown as EmailService,
      );

      await expect(service.approve('org', 'loan-1', 'staff')).resolves.toEqual({
        id: 'loan-1',
      });
      expect(notify).toHaveBeenCalledTimes(1);
      expect(sendLoanApproved).toHaveBeenCalledTimes(1);

      await expect(
        service.disburse('org', 'loan-1', '2026-01-01', 'staff'),
      ).resolves.toMatchObject({ loan: { id: 'loan-1' } });
      expect(notify).toHaveBeenCalledTimes(2);
      expect(sendLoanDisbursed).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('rejects disburse with BadRequestException when loan exists in a non-approved status', async () => {
    const h = harness();
    h.tx.loan.findFirstOrThrow.mockResolvedValueOnce({
      id: 'loan-1',
      status: 'pending_approval',
      customer: { email: null },
      loanProduct: h.product,
    });
    await expect(
      h.service.disburse('org', 'loan-1', '2026-01-01', 'staff'),
    ).rejects.toThrow(BadRequestException);
    expect(h.tx.loanSchedule.createMany).not.toHaveBeenCalled();
  });
});
