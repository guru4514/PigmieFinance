import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { LoansService } from './loans.service';
import { QueryLoanDto } from './dto/query-loan.dto';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { EmailService } from '../email/email.service';
import { StaffUser } from '../../common/types/request-user.type';

function harness() {
  const tx = {
    loan: {
      findMany: jest
        .fn<Promise<unknown[]>, [Prisma.LoanFindManyArgs]>()
        .mockResolvedValue([]),
      findFirst: jest
        .fn<Promise<unknown>, [Prisma.LoanFindFirstArgs]>()
        .mockResolvedValue(null),
      count: jest
        .fn<Promise<number>, [Prisma.LoanCountArgs]>()
        .mockResolvedValue(0),
    },
  };
  const service = new LoansService(
    {
      run: <T>(
        _org: string,
        action: (client: Prisma.TransactionClient) => Promise<T>,
      ) => action(tx as unknown as Prisma.TransactionClient),
    } as unknown as TenantPrismaService,
    {} as NotificationsService,
    {} as EmailService,
  );
  return { service, tx };
}

describe('Loans list query search and scoping', () => {
  const baseStaff: StaffUser = {
    type: 'staff',
    id: 'staff-1',
    organizationId: 'org-1',
    role: 'org_admin',
    branchId: null,
  };

  it('validates search strings up to 100 chars on QueryLoanDto', async () => {
    const validDto = plainToInstance(QueryLoanDto, { search: 'LN-2026-0001' });
    expect(await validate(validDto)).toHaveLength(0);

    const tooLongDto = plainToInstance(QueryLoanDto, {
      search: 'x'.repeat(101),
    });
    expect(await validate(tooLongDto)).not.toHaveLength(0);

    const nonStringDto = plainToInstance(QueryLoanDto, { search: { bad: 1 } });
    expect(await validate(nonStringDto)).not.toHaveLength(0);
  });

  it('applies trimmed search across loanCode, customer fullName, and phone for org_admin', async () => {
    const { service, tx } = harness();
    await service.findAll('org-1', baseStaff, {
      page: 2,
      limit: 10,
      status: 'active',
      search: '  LN-42  ',
    });

    const expectedWhere: Prisma.LoanWhereInput = {
      organizationId: 'org-1',
      status: 'active',
      AND: [
        {
          OR: [
            { loanCode: { contains: 'LN-42', mode: 'insensitive' } },
            {
              customer: {
                fullName: { contains: 'LN-42', mode: 'insensitive' },
              },
            },
            { customer: { phone: { contains: 'LN-42' } } },
          ],
        },
      ],
    };

    expect(tx.loan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expectedWhere,
        skip: 10,
        take: 10,
      }),
    );
    expect(tx.loan.count).toHaveBeenCalledWith({ where: expectedWhere });
  });

  it('preserves branch_manager branch scope alongside search AND predicate', async () => {
    const { service, tx } = harness();
    await service.findAll(
      'org-1',
      {
        ...baseStaff,
        id: 'mgr-1',
        role: 'branch_manager',
        branchId: 'branch-a',
      },
      { search: '98765', agentId: 'agent-2' },
    );

    expect(tx.loan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId: 'org-1',
          customer: { branchId: 'branch-a' },
          assignedAgentId: 'agent-2',
          AND: [
            {
              OR: [
                { loanCode: { contains: '98765', mode: 'insensitive' } },
                {
                  customer: {
                    fullName: { contains: '98765', mode: 'insensitive' },
                  },
                },
                { customer: { phone: { contains: '98765' } } },
              ],
            },
          ],
        },
      }),
    );
  });

  it('enforces agent scope alongside search even if a different agentId is requested', async () => {
    const { service, tx } = harness();
    await service.findAll(
      'org-1',
      { ...baseStaff, id: 'agent-1', role: 'agent', branchId: 'branch-a' },
      { search: 'Alice', agentId: 'other-agent' },
    );

    expect(tx.loan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId: 'org-1',
          assignedAgentId: 'agent-1',
          AND: [
            {
              OR: [
                { loanCode: { contains: 'Alice', mode: 'insensitive' } },
                {
                  customer: {
                    fullName: { contains: 'Alice', mode: 'insensitive' },
                  },
                },
                { customer: { phone: { contains: 'Alice' } } },
              ],
            },
          ],
        },
      }),
    );
  });

  it('ignores blank search strings and denies branchless managers', async () => {
    const { service, tx } = harness();
    await service.findAll('org-1', baseStaff, { search: '   ' });
    expect(tx.loan.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: 'org-1' },
      }),
    );

    await expect(
      service.findAll(
        'org-1',
        { ...baseStaff, role: 'branch_manager', branchId: null },
        { search: 'LN' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('strips idProofNumberEncrypted from customer returned by findOne', async () => {
    const { service, tx } = harness();
    tx.loan.findFirst.mockResolvedValue({
      id: 'loan-1',
      organizationId: 'org-1',
      customer: {
        id: 'cust-1',
        fullName: 'Borrower',
        idProofNumberEncrypted: Buffer.from([1, 2, 3]),
      },
    });

    const result = await service.findOne('org-1', 'loan-1');
    expect(result.customer).not.toHaveProperty('idProofNumberEncrypted');
    expect(result.customer).toEqual({ id: 'cust-1', fullName: 'Borrower' });
  });
});
