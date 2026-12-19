const updateUserById = jest.fn();
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { admin: { updateUserById } },
  }),
}));
jest.mock('../../common/utils/jwks-verifier.util', () => ({
  verifySupabaseToken: jest.fn(),
}));
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CustomersService } from './customers.service';
import { CustomersController } from './customers.controller';
import { CustomerPdfService } from './customer-pdf.service';
import { QueryCustomerDto } from './dto/query-customer.dto';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { BulkCreateCustomerDto } from './dto/customer.dto';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { EncryptionService } from '../../services/encryption.service';
import { StaffUser } from '../../common/types/request-user.type';
import type { Response } from 'express';

describe('Customer write assignment boundaries', () => {
  const actor: StaffUser = {
    type: 'staff',
    id: 'agent',
    organizationId: 'org',
    role: 'agent',
    branchId: 'branch',
  };
  const findCustomer = jest.fn();
  const findManyCustomers = jest.fn();
  const countCustomers = jest.fn();
  const findStaff = jest.fn();
  const findBranch = jest.fn();
  const create = jest.fn<Promise<unknown>, [{ data: unknown }]>();
  const createMany = jest.fn();
  const update = jest.fn();
  const updateLoans = jest.fn();
  const groupBy = jest.fn();
  const findLoans = jest.fn();
  const executeRaw = jest
    .fn<Promise<number>, [TemplateStringsArray, ...unknown[]]>()
    .mockResolvedValue(1);
  const tx = {
    $executeRaw: executeRaw,
    customer: {
      findUnique: findCustomer,
      findMany: findManyCustomers,
      count: countCustomers,
      create,
      createMany,
      update,
      groupBy,
    },
    staff: { findUnique: findStaff, findFirst: findStaff },
    branch: { findFirst: findBranch },
    loan: { updateMany: updateLoans, findMany: findLoans },
  } as unknown as Prisma.TransactionClient;
  let service: CustomersService;

  it('denies customer deactivation after administrator access is revoked', async () => {
    findStaff.mockResolvedValue(null);
    await expect(service.remove('org', 'customer', 'admin')).rejects.toThrow(
      ForbiddenException,
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('uses the current manager branch when deactivating a customer', async () => {
    findStaff.mockResolvedValue({
      role: 'branch_manager',
      branchId: 'current-branch',
    });
    await service.remove('org', 'customer', 'manager');
    expect(findCustomer).toHaveBeenCalledWith({
      where: {
        id: 'customer',
        organizationId: 'org',
        branchId: 'current-branch',
      },
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'customer', organizationId: 'org' },
      data: { isActive: false, portalAccessEnabled: false },
    });
  });
  const originalUrl = process.env.SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  beforeAll(() => {
    process.env.SUPABASE_URL = 'https://synthetic.invalid';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-key';
  });
  afterAll(() => {
    if (originalUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
  });
  beforeEach(() => {
    jest.resetAllMocks();
    service = new CustomersService(
      {
        run: <T>(
          _org: string,
          action: (client: Prisma.TransactionClient) => Promise<T>,
        ) => action(tx),
      } as TenantPrismaService,
      {} as EncryptionService,
    );
    findCustomer.mockResolvedValue({
      id: 'customer',
      assignedAgentId: 'agent',
      branchId: 'branch',
    });
    findStaff.mockResolvedValue({
      id: 'agent',
      role: 'agent',
      isActive: true,
      branchId: 'branch',
    });
    findBranch.mockResolvedValue({ id: 'branch' });
    create.mockImplementation((args: { data: unknown }) =>
      Promise.resolve(args.data),
    );
    update.mockResolvedValue({ id: 'customer' });
    createMany.mockResolvedValue({ count: 2 });
    groupBy.mockResolvedValue([]);
    findManyCustomers.mockResolvedValue([]);
    countCustomers.mockResolvedValue(0);
    findLoans.mockResolvedValue([]);
    executeRaw.mockResolvedValue(1);
    updateUserById.mockResolvedValue({
      error: null,
      data: { user: { id: 'auth-1' } },
    });
  });
  it('assigns agent-created customers to the actor and their branch by default', async () => {
    await service.create(
      'org',
      { fullName: 'Synthetic borrower', phone: '0000000000' },
      actor,
    );
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      data: {
        assignedAgentId: 'agent',
        branchId: 'branch',
      },
    });
    expect(findStaff).toHaveBeenCalledWith({
      where: {
        id: 'agent',
        organizationId: 'org',
        isActive: true,
        role: 'agent',
        branchId: 'branch',
      },
      select: { id: true },
    });
  });
  it.each([{ assignedAgentId: 'other-agent' }, { branchId: 'other-branch' }])(
    'rejects agent creation outside the actor scope %j',
    async (changes) => {
      await expect(
        service.create(
          'org',
          { fullName: 'Sample', phone: '0000000000', ...changes },
          actor,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(create).not.toHaveBeenCalled();
    },
  );
  it.each([{ assignedAgentId: 'other-agent' }, { branchId: 'other-branch' }])(
    'rejects reassignment through a normal agent update %j',
    async (changes) => {
      await expect(
        service.update('org', 'customer', changes, actor),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(update).not.toHaveBeenCalled();
    },
  );
  it('keeps contact updates possible without revalidating unchanged assignments', async () => {
    await service.update('org', 'customer', { phone: '0000000001' }, actor);
    expect(update).toHaveBeenCalledWith({
      where: { id: 'customer', organizationId: 'org' },
      data: { phone: '0000000001' },
    });
    expect(findStaff).toHaveBeenCalledTimes(1);
    expect(findStaff).toHaveBeenCalledWith({
      where: { id: actor.id, organizationId: 'org', isActive: true },
    });
  });
  it('defaults manager-created customers to their branch', async () => {
    findStaff.mockResolvedValueOnce({
      id: 'agent',
      role: 'branch_manager',
      isActive: true,
      branchId: 'branch',
    });
    await service.create(
      'org',
      { fullName: 'Sample', phone: '0000000000' },
      { ...actor, role: 'branch_manager' },
    );
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      data: { branchId: 'branch' },
    });
  });
  it('rejects manager writes to another branch and managers without an assignment', async () => {
    findStaff.mockResolvedValueOnce({
      id: 'agent',
      role: 'branch_manager',
      isActive: true,
      branchId: 'branch',
    });
    await expect(
      service.create(
        'org',
        { fullName: 'Sample', phone: '0000000000', branchId: 'other' },
        { ...actor, role: 'branch_manager' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    findStaff.mockResolvedValueOnce({
      id: 'agent',
      role: 'branch_manager',
      isActive: true,
      branchId: null,
    });
    await expect(
      service.create(
        'org',
        { fullName: 'Sample', phone: '0000000000' },
        { ...actor, role: 'branch_manager', branchId: null },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(create).not.toHaveBeenCalled();
  });
  it('validates organization-owned branches and active agent assignments for administrators', async () => {
    findStaff.mockResolvedValueOnce({
      id: 'agent',
      role: 'org_admin',
      isActive: true,
      branchId: null,
    });
    findBranch.mockResolvedValue(null);
    await expect(
      service.create(
        'org',
        { fullName: 'Sample', phone: '0000000000', branchId: 'foreign' },
        { ...actor, role: 'org_admin' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    findBranch.mockResolvedValue({ id: 'branch' });
    findStaff
      .mockResolvedValueOnce({
        id: 'agent',
        role: 'org_admin',
        isActive: true,
        branchId: null,
      })
      .mockResolvedValueOnce(null);
    await expect(
      service.create(
        'org',
        {
          fullName: 'Sample',
          phone: '0000000000',
          branchId: 'branch',
          assignedAgentId: 'foreign',
        },
        { ...actor, role: 'org_admin' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });
  it('validates all bulk rows before creating any records', async () => {
    findStaff.mockResolvedValueOnce({
      id: 'agent',
      role: 'branch_manager',
      isActive: true,
      branchId: 'branch',
    });
    await expect(
      service.bulkCreate(
        'org',
        {
          customers: [
            { fullName: 'Sample A', phone: '0000000000' },
            { fullName: 'Sample B', phone: '0000000001', branchId: 'foreign' },
          ],
        },
        { ...actor, role: 'branch_manager' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(createMany).not.toHaveBeenCalled();
  });
  it.each(['agent', 'branch_manager', 'org_admin'] as const)(
    'scopes KYC summaries for %s',
    async (role) => {
      await service.getKycSummary('org', { ...actor, role });
      expect(groupBy).toHaveBeenCalledWith({
        by: ['kycStatus'],
        where: {
          organizationId: 'org',
          ...(role === 'agent' ? { assignedAgentId: 'agent' } : {}),
          ...(role === 'branch_manager' ? { branchId: 'branch' } : {}),
        },
        _count: { id: true },
      });
    },
  );
  it.each(['invented_status', null, 123])(
    'rejects invalid KYC status %j before database mutation',
    async (status) => {
      await expect(
        service.updateKycStatus('org', 'customer', status),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(update).not.toHaveBeenCalled();
    },
  );
  it('keeps pending and approved loan assignments consistent after administrator reassignment', async () => {
    findStaff.mockResolvedValueOnce({
      id: 'agent',
      role: 'org_admin',
      isActive: true,
      branchId: 'branch',
    });
    await service.update(
      'org',
      'customer',
      { assignedAgentId: 'new-agent' },
      { ...actor, role: 'org_admin' },
    );
    expect(updateLoans).toHaveBeenCalledWith({
      where: {
        customerId: 'customer',
        organizationId: 'org',
        status: {
          in: ['pending_approval', 'active', 'approved', 'defaulted'],
        },
      },
      data: { assignedAgentId: 'new-agent' },
    });
  });
  it('rejects staff deactivated after the route guard', async () => {
    findStaff.mockResolvedValue(null);
    await expect(
      service.update('org', 'customer', { phone: '0000000001' }, actor),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(update).not.toHaveBeenCalled();
  });
  it('uses the current role instead of stale administrator permissions', async () => {
    await expect(
      service.update(
        'org',
        'customer',
        { assignedAgentId: 'other-agent' },
        { ...actor, role: 'org_admin' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(update).not.toHaveBeenCalled();
    expect(updateLoans).not.toHaveBeenCalled();
  });
  it('uses the current manager branch instead of a stale branch claim', async () => {
    findStaff.mockResolvedValue({
      id: 'agent',
      role: 'branch_manager',
      isActive: true,
      branchId: 'new-branch',
    });
    await expect(
      service.update(
        'org',
        'customer',
        { phone: '0000000001' },
        { ...actor, role: 'branch_manager' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(update).not.toHaveBeenCalled();
  });
  it('rejects a customer reassigned after the route guard', async () => {
    findCustomer.mockResolvedValue({
      id: 'customer',
      assignedAgentId: 'other-agent',
      branchId: 'branch',
    });
    await expect(
      service.update('org', 'customer', { phone: '0000000001' }, actor),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(update).not.toHaveBeenCalled();
  });

  it('validates QueryCustomerDto kycStatus enum values', async () => {
    const valid = plainToInstance(QueryCustomerDto, { kycStatus: 'verified' });
    expect(await validate(valid)).toHaveLength(0);

    const invalid = plainToInstance(QueryCustomerDto, {
      kycStatus: 'invented_status',
    });
    expect(await validate(invalid)).not.toHaveLength(0);
  });

  it.each(['agent', 'branch_manager', 'org_admin'] as const)(
    'filters customers by kycStatus while preserving %s scope',
    async (role) => {
      await service.findAll(
        'org',
        {
          kycStatus: 'verified',
          branchId: 'forged-branch',
          agentId: 'forged-agent',
          search: '  asha  ',
        },
        { ...actor, role },
      );

      const expectedWhere: Prisma.CustomerWhereInput = {
        organizationId: 'org',
        kycStatus: 'verified',
        ...(role === 'agent'
          ? { branchId: 'forged-branch', assignedAgentId: 'agent' }
          : role === 'branch_manager'
            ? { branchId: 'branch', assignedAgentId: 'forged-agent' }
            : { branchId: 'forged-branch', assignedAgentId: 'forged-agent' }),
        OR: [
          { fullName: { contains: 'asha', mode: 'insensitive' } },
          { phone: { contains: 'asha' } },
          { email: { contains: 'asha', mode: 'insensitive' } },
        ],
      };

      expect(countCustomers).toHaveBeenCalledWith({ where: expectedWhere });
      expect(findManyCustomers).toHaveBeenCalledWith({
        where: expectedWhere,
        skip: 0,
        take: 20,
        orderBy: { createdAt: 'desc' },
      });
    },
  );

  it('denies branchless managers on customer list queries', async () => {
    await expect(
      service.findAll(
        'org',
        { kycStatus: 'submitted' },
        { ...actor, role: 'branch_manager', branchId: null },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(findManyCustomers).not.toHaveBeenCalled();
  });

  it('parses YYYY-MM-DD dateOfBirth to UTC Date in create, update, and bulkCreate and rejects invalid dates', async () => {
    await service.create(
      'org',
      { fullName: 'Sample', phone: '9876543210', dateOfBirth: '1992-05-14' },
      actor,
    );
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      data: {
        dateOfBirth: new Date('1992-05-14T00:00:00.000Z'),
      },
    });

    await service.update(
      'org',
      'customer',
      { dateOfBirth: '1993-08-20' },
      actor,
    );
    expect(update).toHaveBeenCalledWith({
      where: { id: 'customer', organizationId: 'org' },
      data: { dateOfBirth: new Date('1993-08-20T00:00:00.000Z') },
    });

    findStaff.mockResolvedValueOnce({
      id: 'agent',
      role: 'org_admin',
      isActive: true,
      branchId: null,
    });
    await service.bulkCreate(
      'org',
      {
        customers: [
          {
            fullName: 'Sample',
            phone: '9876543210',
            dateOfBirth: '1990-01-02',
          },
        ],
      },
      { ...actor, role: 'org_admin' },
    );
    expect(createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          dateOfBirth: new Date('1990-01-02T00:00:00.000Z'),
        }),
      ],
    });

    await expect(
      service.create(
        'org',
        { fullName: 'Bad', phone: '9876543210', dateOfBirth: '1990-02-30' },
        actor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.update(
        'org',
        'customer',
        { dateOfBirth: '1990-01-01T00:00:00Z' },
        actor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('forbids agents from changing isActive and disables portalAccessEnabled when admins deactivate', async () => {
    await expect(
      service.update('org', 'customer', { isActive: false }, actor),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(update).not.toHaveBeenCalled();

    findStaff.mockResolvedValueOnce({
      id: 'admin',
      role: 'org_admin',
      isActive: true,
      branchId: null,
    });
    await service.update(
      'org',
      'customer',
      { isActive: false },
      { ...actor, id: 'admin', role: 'org_admin', branchId: null },
    );
    expect(update).toHaveBeenCalledWith({
      where: { id: 'customer', organizationId: 'org' },
      data: { isActive: false, portalAccessEnabled: false },
    });
  });

  it('scopes findLoans by assignedAgentId for agents and branch for managers', async () => {
    await service.findLoans('org', 'customer', actor);
    expect(findLoans).toHaveBeenCalledWith({
      where: {
        customerId: 'customer',
        organizationId: 'org',
        assignedAgentId: 'agent',
      },
      orderBy: { createdAt: 'desc' },
    });

    await service.findLoans('org', 'customer', {
      ...actor,
      role: 'branch_manager',
      branchId: 'branch-1',
    });
    expect(findLoans).toHaveBeenLastCalledWith({
      where: {
        customerId: 'customer',
        organizationId: 'org',
        customer: { branchId: 'branch-1' },
      },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('checks active branch with FOR SHARE during assignment validation', async () => {
    findStaff.mockResolvedValueOnce({
      id: 'agent',
      role: 'org_admin',
      isActive: true,
      branchId: null,
    });
    await service.create(
      'org',
      {
        fullName: 'Sample',
        phone: '9876543210',
        branchId: '00000000-0000-4000-8000-000000000010',
      },
      { ...actor, role: 'org_admin' },
    );
    expect(findBranch).toHaveBeenCalledWith({
      where: {
        id: '00000000-0000-4000-8000-000000000010',
        organizationId: 'org',
        isActive: true,
      },
      select: { id: true },
    });
    expect(
      executeRaw.mock.calls.some((call) =>
        String(call[0].join('')).includes('FROM branches'),
      ),
    ).toBe(true);
  });

  it('validates UpdateCustomerDto email, strict dateOfBirth, and BulkCreateCustomerDto bounds', async () => {
    expect(
      await validate(
        plainToInstance(UpdateCustomerDto, { email: 'not-an-email' }),
      ),
    ).not.toHaveLength(0);
    expect(
      await validate(
        plainToInstance(CreateCustomerDto, {
          fullName: 'Alice',
          phone: '9876543210',
          dateOfBirth: '1990-02-30',
        }),
      ),
    ).not.toHaveLength(0);
    expect(
      await validate(plainToInstance(BulkCreateCustomerDto, { customers: [] })),
    ).not.toHaveLength(0);
    const overMax = Array.from({ length: 101 }, (_, i) => ({
      fullName: `Cust ${i}`,
      phone: '9876543210',
    }));
    expect(
      await validate(
        plainToInstance(BulkCreateCustomerDto, { customers: overMax }),
      ),
    ).not.toHaveLength(0);
  });

  it('sanitizes non-Latin-1 and control characters in passbook Content-Disposition header', async () => {
    const findOneMock = jest.fn().mockResolvedValue({
      id: 'cust-1',
      fullName: 'राजू कुमार "Test"\r\nX-Injected: 1',
    });
    const generatePassbook = jest
      .fn()
      .mockResolvedValue(Buffer.from('%PDF-1.4'));
    const controller = new CustomersController(
      { findOne: findOneMock } as unknown as CustomersService,
      { generatePassbook } as unknown as CustomerPdfService,
    );
    const headers: Record<string, unknown> = {};
    const res = {
      set: jest.fn((next: Record<string, unknown>) =>
        Object.assign(headers, next),
      ),
      end: jest.fn(),
    } as unknown as Response;

    await controller.downloadPassbook('cust-1', actor, res);
    expect(findOneMock).toHaveBeenCalledTimes(1);
    const cd = String(headers['Content-Disposition']);
    expect(cd).toContain('attachment; filename="passbook-');
    expect(cd).toContain("filename*=UTF-8''");
    expect(
      Array.from(cd).every(
        (ch) => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) <= 0x7e,
      ),
    ).toBe(true);
    expect(cd).not.toContain('\r');
    expect(cd).not.toContain('\n');
  });

  it('rejects blank CreateCustomerDto strings and clears empty UpdateCustomerDto fields to null', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    });

    await expect(
      pipe.transform(
        { fullName: '   ', phone: '9876543210' },
        { type: 'body', metatype: CreateCustomerDto },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        { fullName: 'Alice', phone: '   ', email: '' },
        { type: 'body', metatype: CreateCustomerDto },
      ),
    ).rejects.toThrow(BadRequestException);

    const updated = (await pipe.transform(
      { email: '', dateOfBirth: '  ', address: '', isActive: true },
      { type: 'body', metatype: UpdateCustomerDto },
    )) as UpdateCustomerDto;
    expect(updated.email).toBeNull();
    expect(updated.dateOfBirth).toBeNull();
    expect(updated.address).toBeNull();
    expect(updated.isActive).toBe(true);

    await expect(
      pipe.transform(
        { isActive: 'false' },
        { type: 'body', metatype: UpdateCustomerDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('strips idProofNumberEncrypted from customer responses while keeping findOne decryption', async () => {
    const encryptedRow = {
      id: 'customer',
      fullName: 'Borrower',
      assignedAgentId: 'agent',
      branchId: 'branch',
      idProofNumberEncrypted: Buffer.from([1, 2, 3]),
    };
    const svc = new CustomersService(
      {
        run: <T>(
          _org: string,
          action: (client: Prisma.TransactionClient) => Promise<T>,
        ) => action(tx),
      } as TenantPrismaService,
      {
        decrypt: jest.fn().mockReturnValue('ABCDE1234F'),
      } as unknown as EncryptionService,
    );

    findManyCustomers.mockResolvedValueOnce([encryptedRow]);
    countCustomers.mockResolvedValueOnce(1);
    const listRes = await svc.findAll('org', {}, actor);
    expect(listRes.data[0]).not.toHaveProperty('idProofNumberEncrypted');

    findCustomer.mockResolvedValueOnce(encryptedRow);
    const detailRes = await svc.findOne(
      'org',
      'customer',
      'org_admin',
      'admin',
    );
    expect(detailRes).not.toHaveProperty('idProofNumberEncrypted');
    expect(detailRes.idProofNumber).toBe('ABCDE1234F');

    create.mockResolvedValueOnce(encryptedRow);
    const createdRes = await svc.create(
      'org',
      { fullName: 'Borrower', phone: '9876543210' },
      actor,
    );
    expect(createdRes).not.toHaveProperty('idProofNumberEncrypted');
  });

  it('enforces FOR SHARE actor validation in create and branch scope in updateKycStatus', async () => {
    await expect(
      service.create(
        'org',
        { fullName: 'Sample', phone: '9876543210', branchId: 'other-branch' },
        { ...actor, role: 'org_admin' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(create).not.toHaveBeenCalled();

    findStaff.mockResolvedValueOnce({
      role: 'branch_manager',
      branchId: 'branch-a',
    });
    findCustomer.mockResolvedValueOnce(null);
    await expect(
      service.updateKycStatus('org', 'foreign-customer', 'verified', 'manager'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findCustomer).toHaveBeenCalledWith({
      where: {
        id: 'foreign-customer',
        organizationId: 'org',
        branchId: 'branch-a',
      },
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('guards and syncs customer email updates for portal-linked customers and clears null DOB/ID proof', async () => {
    findCustomer.mockResolvedValue({
      id: 'customer',
      email: 'old@example.test',
      authUserId: 'auth-user-1',
      assignedAgentId: 'agent',
      branchId: 'branch',
    });

    await expect(
      service.update('org', 'customer', { email: 'new@example.test' }, actor),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(updateUserById).not.toHaveBeenCalled();

    findStaff.mockResolvedValueOnce({
      id: 'admin',
      role: 'org_admin',
      isActive: true,
      branchId: null,
    });
    await expect(
      service.update(
        'org',
        'customer',
        { email: null },
        { ...actor, id: 'admin', role: 'org_admin', branchId: null },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    findStaff.mockResolvedValueOnce({
      id: 'admin',
      role: 'org_admin',
      isActive: true,
      branchId: null,
    });
    updateUserById.mockResolvedValueOnce({
      error: { code: 'email_exists' },
      data: { user: null },
    });
    await expect(
      service.update(
        'org',
        'customer',
        { email: 'dup@example.test' },
        { ...actor, id: 'admin', role: 'org_admin', branchId: null },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(update).not.toHaveBeenCalled();

    findStaff.mockResolvedValueOnce({
      id: 'admin',
      role: 'org_admin',
      isActive: true,
      branchId: null,
    });
    update.mockResolvedValueOnce({
      id: 'customer',
      email: 'updated@example.test',
      idProofNumberEncrypted: null,
    });
    await service.update(
      'org',
      'customer',
      { email: 'updated@example.test', dateOfBirth: null, idProofNumber: null },
      { ...actor, id: 'admin', role: 'org_admin', branchId: null },
    );
    expect(updateUserById).toHaveBeenCalledWith('auth-user-1', {
      email: 'updated@example.test',
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: 'customer', organizationId: 'org' },
      data: {
        email: 'updated@example.test',
        dateOfBirth: null,
        idProofNumberEncrypted: null,
      },
    });
  });

  it('parses QueryCustomerDto isActive="false" as boolean false with enableImplicitConversion', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    });
    const parsed = (await pipe.transform(
      { isActive: 'false' },
      { type: 'query', metatype: QueryCustomerDto },
    )) as QueryCustomerDto;
    expect(parsed.isActive).toBe(false);
  });
});
