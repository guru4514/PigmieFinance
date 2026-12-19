import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { StaffUser } from '../../common/types/request-user.type';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { ContactImportWorkflow } from './contact-import.workflow';
import { ImportContact } from './contact-import.plan';
import { PreviewContactImportDto } from './dto/contact-import.dto';

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const user: StaffUser = {
  type: 'staff',
  id: uuid(1),
  organizationId: uuid(2),
  role: 'org_admin',
  branchId: null,
};
const contact = (phone = '1234567890'): ImportContact => ({
  fullName: 'Synthetic Name',
  phone,
  email: null,
  address: null,
  branchId: null,
  assignedAgentId: null,
});
const input = (
  ...values: Record<string, unknown>[]
): PreviewContactImportDto => ({
  kind: 'contacts',
  expectedOrganizationId: user.organizationId,
  expectedActorId: user.id,
  rows: values.map((values, index) => ({ row: index + 2, values })),
});
function fixture() {
  type Customer = ImportContact & {
    id: string;
    organizationId: string;
    isActive: boolean;
    portalAccessEnabled: boolean;
  };
  let customers: Customer[] = [];
  let receipts: { id: string; newValue: unknown }[] = [];
  const actor = {
    id: user.id,
    organizationId: user.organizationId,
    role: user.role,
    branchId: user.branchId,
    isActive: true,
  };
  let failAudit = false,
    failCreate = false,
    unavailable = false;
  const writes = jest.fn(),
    audits = jest.fn();
  const assign = jest.fn(
    (
      _tx: Prisma.TransactionClient,
      _org: string,
      data: { branchId?: string; assignedAgentId?: string },
      current: StaffUser,
    ) =>
      Promise.resolve({
        branchId: data.branchId ?? current.branchId,
        assignedAgentId: data.assignedAgentId ?? null,
      }),
  );
  let previous = Promise.resolve();
  const tenant = {
    run: <T>(
      _org: string,
      fn: (tx: Prisma.TransactionClient) => Promise<T>,
    ) => {
      const result = previous.then(async () => {
        const draftCustomers = structuredClone(customers),
          draftReceipts = structuredClone(receipts);
        const tx = {
          $executeRaw: jest.fn(() =>
            unavailable
              ? Promise.reject(new Error('private SQL detail'))
              : Promise.resolve(0),
          ),
          $queryRaw: jest.fn((sql: Prisma.Sql) =>
            Promise.resolve(
              draftCustomers.filter((c) => sql.values.includes(c.phone)),
            ),
          ),
          staff: {
            findFirst: jest.fn(() =>
              Promise.resolve(actor.isActive ? { ...actor } : null),
            ),
          },
          branch: {
            findFirst: jest.fn(() => Promise.resolve({ id: uuid(3) })),
          },
          customer: {
            createMany: ({
              data,
            }: {
              data: (ImportContact & { id: string; organizationId: string })[];
            }) => {
              for (const row of data) writes(row);
              if (failCreate)
                return Promise.reject(new Error('private SQL detail'));
              const created = data.map((row) => ({
                ...row,
                isActive: true,
                portalAccessEnabled: false,
              }));
              draftCustomers.push(...created);
              return Promise.resolve({ count: created.length });
            },
            count: ({
              where,
            }: {
              where: { id: { in: string[] }; branchId?: string };
            }) =>
              Promise.resolve(
                draftCustomers.filter(
                  (c) =>
                    where.id.in.includes(c.id) &&
                    (where.branchId === undefined ||
                      c.branchId === where.branchId),
                ).length,
              ),
          },
          auditLog: {
            findFirst: ({ where }: { where: { id: string } }) =>
              Promise.resolve(
                draftReceipts.find((r) => r.id === where.id) ?? null,
              ),
            create: ({ data }: { data: { id: string; newValue: unknown } }) => {
              audits(data);
              if (failAudit)
                return Promise.reject(new Error('private audit detail'));
              draftReceipts.push({ id: data.id, newValue: data.newValue });
              return Promise.resolve(data);
            },
          },
        } as unknown as Prisma.TransactionClient;
        const result = await fn(tx);
        customers = draftCustomers;
        receipts = draftReceipts;
        return result;
      });
      previous = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
  } as TenantPrismaService;
  return {
    workflow: new ContactImportWorkflow(tenant, assign),
    restart: () => new ContactImportWorkflow(tenant, assign),
    actor,
    assign,
    writes,
    audits,
    customers: () => customers,
    receipts: () => receipts,
    seed: (data = contact(), isActive = true) => {
      customers.push({
        ...data,
        id: randomUUID(),
        organizationId: user.organizationId,
        isActive,
        portalAccessEnabled: false,
      });
    },
    auditFailure: () => {
      failAudit = true;
    },
    createFailure: () => {
      failCreate = true;
    },
    sqlFailure: () => {
      unavailable = true;
    },
  };
}

describe('reviewed atomic contact imports', () => {
  it('previews every row without writes and blocks all writes if one row is invalid', async () => {
    const f = fixture();
    const dto = input(contact(), { fullName: '', phone: 'invalid' });
    const preview = await f.workflow.preview(user.organizationId, dto, user);
    expect(preview.rows.map((row) => row.status)).toEqual(['new', 'invalid']);
    expect(preview.canCommit).toBe(false);
    await expect(
      f.workflow.commit(
        user.organizationId,
        { ...dto, fingerprint: preview.fingerprint },
        user,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(f.writes).not.toHaveBeenCalled();
    expect(f.receipts()).toHaveLength(0);
  });
  it('commits one new customer, reports duplicate rows and recovers the exact result after restart', async () => {
    const f = fixture(),
      dto = input(contact(), contact());
    const preview = await f.workflow.preview(user.organizationId, dto, user);
    expect(preview.rows.map((row) => row.status)).toEqual(['new', 'duplicate']);
    const result = await f.workflow.commit(
      user.organizationId,
      { ...dto, fingerprint: preview.fingerprint },
      user,
    );
    expect(result).toMatchObject({
      successCount: 1,
      skippedCount: 1,
      replayed: false,
    });
    const replay = await f
      .restart()
      .commit(
        user.organizationId,
        { ...dto, fingerprint: preview.fingerprint },
        user,
      );
    expect(replay).toEqual({ ...result, replayed: true });
    expect(f.writes).toHaveBeenCalledTimes(1);
    expect(f.audits).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(f.receipts())).not.toContain('1234567890');
    expect(JSON.stringify(f.receipts())).not.toContain('Synthetic Name');
    expect(
      await f.restart().preview(user.organizationId, dto, user),
    ).toHaveProperty('receipt', replay);
  });
  it('serializes identical overlapping submissions into one write and the same receipt', async () => {
    const f = fixture(),
      dto = input(contact());
    const preview = await f.workflow.preview(user.organizationId, dto, user);
    const [a, b] = await Promise.all([
      f.workflow.commit(
        user.organizationId,
        { ...dto, fingerprint: preview.fingerprint },
        user,
      ),
      f
        .restart()
        .commit(
          user.organizationId,
          { ...dto, fingerprint: preview.fingerprint },
          user,
        ),
    ]);
    expect(a.batchId).toBe(b.batchId);
    expect(a.results).toEqual(b.results);
    expect([a.replayed, b.replayed]).toEqual([false, true]);
    expect(f.customers()).toHaveLength(1);
  });
  it('requires a fresh review when source rows or existing records change', async () => {
    const f = fixture(),
      dto = input(contact());
    const preview = await f.workflow.preview(user.organizationId, dto, user);
    await expect(
      f.workflow.commit(
        user.organizationId,
        { ...input(contact('9876543210')), fingerprint: preview.fingerprint },
        user,
      ),
    ).rejects.toThrow(ConflictException);
    f.seed();
    await expect(
      f.workflow.commit(
        user.organizationId,
        { ...dto, fingerprint: preview.fingerprint },
        user,
      ),
    ).rejects.toThrow(ConflictException);
    expect(f.writes).not.toHaveBeenCalled();
    const refreshed = await f.workflow.preview(user.organizationId, dto, user);
    expect(refreshed.rows[0].status).toBe('existing');
  });
  it('never overwrites conflicting or inactive existing contacts', async () => {
    for (const active of [true, false]) {
      const f = fixture();
      f.seed({ ...contact(), fullName: 'Other Name' }, active);
      const preview = await f.workflow.preview(
        user.organizationId,
        input(contact()),
        user,
      );
      expect(preview.rows[0].status).toBe('conflict');
      expect(preview.rows[0].customerId).toBeUndefined();
      await expect(
        f.workflow.commit(
          user.organizationId,
          { ...input(contact()), fingerprint: preview.fingerprint },
          user,
        ),
      ).rejects.toThrow();
      expect(f.writes).not.toHaveBeenCalled();
    }
  });
  it('rejects conflicting in-file duplicate phones rather than choosing a winner', async () => {
    const f = fixture();
    const preview = await f.workflow.preview(
      user.organizationId,
      input(contact(), { ...contact(), fullName: 'Conflicting Name' }),
      user,
    );
    expect(preview.rows.map((row) => row.status)).toEqual([
      'conflict',
      'conflict',
    ]);
    expect(preview.canCommit).toBe(false);
  });
  it('rechecks current roles and isolates expected organization and actor', async () => {
    const f = fixture(),
      dto = input(contact());
    f.actor.role = 'agent';
    await expect(
      f.workflow.preview(user.organizationId, dto, user),
    ).rejects.toThrow(ForbiddenException);
    f.actor.role = 'org_admin';
    await expect(
      f.workflow.preview(
        user.organizationId,
        { ...dto, expectedOrganizationId: uuid(7) },
        user,
      ),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      f.workflow.preview(
        user.organizationId,
        { ...dto, expectedActorId: uuid(7) },
        user,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(f.writes).not.toHaveBeenCalled();
  });
  it('uses the current manager assignment and hides another branch duplicate identity', async () => {
    const f = fixture();
    f.actor.role = 'branch_manager';
    f.actor.branchId = uuid(3);
    f.seed({ ...contact(), branchId: uuid(4) });
    const preview = await f.workflow.preview(
      user.organizationId,
      input(contact()),
      user,
    );
    expect(f.assign.mock.calls[0][3]).toMatchObject({
      role: 'branch_manager',
      branchId: uuid(3),
    });
    expect(preview.rows[0].status).toBe('conflict');
    expect(preview.rows[0].customerId).toBeUndefined();
    expect(JSON.stringify(preview)).not.toContain(uuid(4));
  });
  it('rolls back contact creation if the exact receipt cannot commit', async () => {
    const f = fixture(),
      dto = input(contact());
    const preview = await f.workflow.preview(user.organizationId, dto, user);
    f.auditFailure();
    await expect(
      f.workflow.commit(
        user.organizationId,
        { ...dto, fingerprint: preview.fingerprint },
        user,
      ),
    ).rejects.toThrow();
    expect(f.writes).toHaveBeenCalledTimes(1);
    expect(f.customers()).toHaveLength(0);
    expect(f.receipts()).toHaveLength(0);
  });
  it('propagates database failures without claiming partial row success', async () => {
    const f = fixture();
    f.sqlFailure();
    await expect(
      f.workflow.preview(user.organizationId, input(contact()), user),
    ).rejects.toThrow();
    expect(f.customers()).toHaveLength(0);
  });
  it('blocks financial fields, wrong kind and oversized batches without creating anything', async () => {
    const f = fixture();
    expect(
      (
        await f.workflow.preview(
          user.organizationId,
          input({ ...contact(), openingBalance: 10 }),
          user,
        )
      ).canCommit,
    ).toBe(false);
    await expect(
      f.workflow.preview(
        user.organizationId,
        { ...input(contact()), kind: 'opening' as 'contacts' },
        user,
      ),
    ).rejects.toThrow(BadRequestException);
    await expect(
      f.workflow.preview(
        user.organizationId,
        input(...Array.from({ length: 201 }, () => contact())),
        user,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(f.writes).not.toHaveBeenCalled();
  });
});
