import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { PortalService } from './portal.service';

function harness() {
  const tx = {
    customer: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'customer-a',
        fullName: 'Portal Customer',
        phone: '9876543210',
      }),
    },
    loan: {
      count: jest.fn().mockResolvedValue(2),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue({
        id: 'loan-a',
        customerId: 'customer-a',
        organizationId: 'org-a',
      }),
    },
    loanSchedule: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    collection: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  const tenant = {
    run: (
      _org: string,
      callback: (client: Prisma.TransactionClient) => Promise<unknown>,
    ) => callback(tx as unknown as Prisma.TransactionClient),
  };

  return {
    service: new PortalService(tenant as unknown as TenantPrismaService),
    tx,
  };
}

describe('PortalService organizationId query scoping', () => {
  it('scopes customer and active loan count by organizationId in getMe', async () => {
    const { service, tx } = harness();
    const res = await service.getMe('org-a', 'customer-a');

    expect(tx.customer.findUnique).toHaveBeenCalledWith({
      where: { id: 'customer-a', organizationId: 'org-a' },
    });
    expect(tx.loan.count).toHaveBeenCalledWith({
      where: {
        customerId: 'customer-a',
        organizationId: 'org-a',
        status: 'active',
      },
    });
    expect(res).toEqual({
      fullName: 'Portal Customer',
      phone: '9876543210',
      activeLoans: 2,
    });
  });

  it('scopes loan, schedule, and collection queries by organizationId', async () => {
    const { service, tx } = harness();

    await service.getLoanDetails('org-a', 'customer-a', 'loan-a');
    expect(tx.loan.findUnique).toHaveBeenCalledWith({
      where: { id: 'loan-a', organizationId: 'org-a' },
      include: { loanProduct: true },
    });

    await service.getLoanSchedule('org-a', 'customer-a', 'loan-a');
    expect(tx.loanSchedule.findMany).toHaveBeenCalledWith({
      where: { loanId: 'loan-a', loan: { organizationId: 'org-a' } },
      orderBy: { installmentNumber: 'asc' },
    });

    await service.getLoanCollections('org-a', 'customer-a', 'loan-a');
    expect(tx.collection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          loanId: 'loan-a',
          customerId: 'customer-a',
          organizationId: 'org-a',
        },
      }),
    );
  });

  it('throws NotFoundException when loan belongs to another organization and ForbiddenException for another customer', async () => {
    const { service, tx } = harness();
    tx.loan.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.getLoanDetails('org-a', 'customer-a', 'foreign-loan'),
    ).rejects.toThrow(NotFoundException);

    tx.loan.findUnique.mockResolvedValueOnce({
      id: 'loan-b',
      customerId: 'customer-b',
      organizationId: 'org-a',
    });
    await expect(
      service.getLoanCollections('org-a', 'customer-a', 'loan-b'),
    ).rejects.toThrow(ForbiddenException);
  });
});
