import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { OrganizationsService } from './organizations.service';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { publicStaffSelect } from '../staff/staff.service';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateBranchDto } from './dto/create-branch.dto';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';

function harness() {
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([
      {
        email: 'synthetic@example.test',
        confirmed: true,
        banned: false,
        provisioning: false,
      },
    ]),
    staff: {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue({ id: 'admin' }),
      create: jest.fn().mockResolvedValue({ id: 'staff' }),
    },
    customer: { findUnique: jest.fn().mockResolvedValue(null) },
    organization: {
      create: jest.fn().mockResolvedValue({ id: 'org' }),
      findUnique: jest.fn().mockResolvedValue({ id: 'org' }),
      update: jest.fn().mockResolvedValue({ id: 'org' }),
    },
    branch: {
      create: jest.fn().mockResolvedValue({ id: 'branch' }),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue({ id: 'branch' }),
      update: jest.fn().mockResolvedValue({ id: 'branch' }),
    },
  };
  const run = (
    _org: string,
    callback: (client: Prisma.TransactionClient) => Promise<unknown>,
  ) => callback(tx as unknown as Prisma.TransactionClient);
  const prisma = {
    runOnboarding: (
      _auth: string,
      _org: string,
      callback: (client: Prisma.TransactionClient) => Promise<unknown>,
    ) => callback(tx as unknown as Prisma.TransactionClient),
    $transaction: (
      callback: (client: Prisma.TransactionClient) => Promise<unknown>,
    ) => callback(tx as unknown as Prisma.TransactionClient),
  };
  return {
    service: new OrganizationsService(
      prisma as unknown as PrismaService,
      { run } as unknown as TenantPrismaService,
    ),
    tx,
  };
}
const dto = {
  organizationName: 'Synthetic',
  adminFullName: 'Synthetic',
  adminEmail: 'synthetic@example.test',
};
describe('Organization identity and actor authorization', () => {
  it('accepts boolean activation but rejects strings under implicit transformation', async () => {
    expect(
      await validate(
        plainToInstance(
          UpdateBranchDto,
          { isActive: false },
          { enableImplicitConversion: true },
        ),
      ),
    ).toHaveLength(0);
    expect(
      await validate(
        plainToInstance(
          UpdateBranchDto,
          { isActive: 'false' },
          { enableImplicitConversion: true },
        ),
      ),
    ).toHaveLength(1);
  });
  it('keeps inactive management reads administrator-only and normal option lists active-only', async () => {
    const { service, tx } = harness();
    await service.getBranches('org', 'admin', true);
    expect(tx.staff.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          role: { in: ['org_admin'] },
        }) as unknown,
      }),
    );
    expect(tx.branch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'org' } }),
    );
    await service.getBranches('org', 'admin');
    expect(tx.branch.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { organizationId: 'org', isActive: true },
      }),
    );
  });
  it('revives an inactive branch under tenant and administrator locks', async () => {
    const { service, tx } = harness();
    tx.branch.findFirst.mockResolvedValue({ id: 'branch', isActive: false });
    await service.updateBranch('org', 'branch', { isActive: true }, 'admin');
    expect(tx.branch.update).toHaveBeenCalledWith({
      where: { id: 'branch', organizationId: 'org' },
      data: { isActive: true },
    });
  });
  it.each(
    [
      [],
      [{ email: dto.adminEmail, confirmed: false }],
      [{ email: dto.adminEmail, confirmed: true, banned: true }],
      [{ email: dto.adminEmail, confirmed: true, provisioning: true }],
    ].map((identity) => ({ identity })),
  )('denies ineligible provider identities', async ({ identity }) => {
    const { service, tx } = harness();
    tx.$queryRaw.mockResolvedValue(identity);
    await expect(service.createOrganization('identity', dto)).rejects.toThrow(
      ForbiddenException,
    );
    expect(tx.organization.create).not.toHaveBeenCalled();
  });
  it('rejects a forged administrator email', async () => {
    const { service, tx } = harness();
    await expect(
      service.createOrganization('identity', {
        ...dto,
        adminEmail: 'other@example.test',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(tx.organization.create).not.toHaveBeenCalled();
  });
  it.each(['staff', 'customer'] as const)(
    'preserves existing %s links before any organization write',
    async (kind) => {
      const { service, tx } = harness();
      tx[kind].findUnique.mockResolvedValue({ id: 'existing' });
      await expect(service.createOrganization('identity', dto)).rejects.toThrow(
        ConflictException,
      );
      expect(tx.organization.create).not.toHaveBeenCalled();
    },
  );
  it('uses verified provider email, public fields and consistent schema defaults', async () => {
    const { service, tx } = harness();
    await service.createOrganization('identity', dto);
    expect(tx.staff.create).toHaveBeenCalledWith(
      expect.objectContaining({
        select: publicStaffSelect,
        data: expect.objectContaining({
          email: dto.adminEmail,
          authUserId: 'identity',
          role: 'org_admin',
        }) as unknown,
      }),
    );
    expect(tx.organization.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currency: 'INR',
          timezone: 'Asia/Kolkata',
        }) as unknown,
      }),
    );
  });
  it.each([
    'organization',
    'branch-create',
    'branch-update',
    'branch-delete',
    'organization-read',
    'branch-list',
    'branch-read',
  ])(
    'rejects %s for an inactive, foreign or ineligible current actor',
    async (kind) => {
      const { service, tx } = harness();
      tx.staff.findFirst.mockResolvedValue(null);
      const requests: Record<string, () => Promise<unknown>> = {
        organization: () =>
          service.updateOrganization('org', { name: 'changed' }, 'admin'),
        'branch-create': () =>
          service.createBranch('org', { name: 'Synthetic' }, 'admin'),
        'branch-update': () =>
          service.updateBranch('org', 'branch', { name: 'changed' }, 'admin'),
        'branch-delete': () => service.deleteBranch('org', 'branch', 'admin'),
        'organization-read': () => service.getMyOrganization('org', 'admin'),
        'branch-list': () => service.getBranches('org', 'admin'),
        'branch-read': () => service.getBranch('org', 'branch', 'admin'),
      };
      await expect(requests[kind]()).rejects.toThrow(ForbiddenException);
      expect(tx.organization.update).not.toHaveBeenCalled();
      expect(tx.branch.update).not.toHaveBeenCalled();
      expect(tx.branch.create).not.toHaveBeenCalled();
      expect(tx.branch.findMany).not.toHaveBeenCalled();
    },
  );
  it('keeps organization predicates on branch mutations and hides missing branches', async () => {
    const { service, tx } = harness();
    await service.updateBranch('org', 'branch', { name: 'changed' }, 'admin');
    expect(tx.branch.update).toHaveBeenCalledWith({
      where: { id: 'branch', organizationId: 'org' },
      data: { name: 'changed' },
    });
    tx.branch.findFirst.mockResolvedValue(null);
    await expect(
      service.deleteBranch('org', 'foreign', 'admin'),
    ).rejects.toThrow(NotFoundException);
  });

  it('validates currency length, operatorType, and trimmed non-empty strings on org and branch DTOs', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    });

    const validOrg = (await pipe.transform(
      {
        organizationName: '  Acme Finance  ',
        operatorType: 'individual',
        currency: ' INR ',
        adminFullName: '  Admin User ',
        adminEmail: ' admin@example.test ',
      },
      { type: 'body', metatype: CreateOrganizationDto },
    )) as CreateOrganizationDto;
    expect(validOrg.organizationName).toBe('Acme Finance');
    expect(validOrg.currency).toBe('INR');

    await expect(
      pipe.transform(
        {
          organizationName: 'Acme',
          operatorType: 'coop',
          adminFullName: 'Admin',
          adminEmail: 'admin@example.test',
        },
        { type: 'body', metatype: CreateOrganizationDto },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        { currency: 'IN' },
        { type: 'body', metatype: UpdateOrganizationDto },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        { name: '   ' },
        { type: 'body', metatype: CreateBranchDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('includes active staff _count and mapped staffCount in getBranches', async () => {
    const { service, tx } = harness();
    tx.branch.findMany.mockResolvedValue([
      {
        id: 'branch-1',
        organizationId: 'org',
        name: 'Main Branch',
        address: '123 Road',
        isActive: true,
        _count: { staff: 4 },
      },
    ]);

    const result = await service.getBranches('org', 'admin', false);
    expect(tx.branch.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'org', isActive: true },
      include: {
        _count: {
          select: {
            staff: { where: { isActive: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(result).toEqual([
      expect.objectContaining({
        id: 'branch-1',
        staffCount: 4,
        _count: { staff: 4 },
      }),
    ]);
  });
});
