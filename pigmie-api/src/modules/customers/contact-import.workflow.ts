import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { StaffUser } from '../../common/types/request-user.type';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import {
  CommitContactImportDto,
  PreviewContactImportDto,
} from './dto/contact-import.dto';
import {
  contactBatchId,
  importDigest,
  ImportContact,
  normalizeContactRows,
  PlannedContactRow,
  sameContact,
} from './contact-import.plan';

type Assignment = (
  tx: Prisma.TransactionClient,
  org: string,
  contact: { branchId?: string; assignedAgentId?: string },
  actor: StaffUser,
) => Promise<{ branchId?: string | null; assignedAgentId?: string | null }>;
const storedReceipt = z
  .object({
    version: z.literal(1),
    requestHash: z.string().regex(/^[a-f0-9]{64}$/),
    committedAt: z.string().datetime(),
    results: z
      .array(
        z
          .object({
            row: z.number().int().positive(),
            customerId: z.string().uuid(),
            status: z.enum(['created', 'existing', 'duplicate']),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();
type StoredReceipt = z.infer<typeof storedReceipt>;
const response = (
  batchId: string,
  receipt: StoredReceipt,
  replayed: boolean,
) => ({
  kind: 'contacts' as const,
  batchId,
  committedAt: receipt.committedAt,
  replayed,
  totalRows: receipt.results.length,
  successCount: receipt.results.filter((row) => row.status === 'created')
    .length,
  skippedCount: receipt.results.filter((row) => row.status !== 'created')
    .length,
  results: receipt.results,
});
type Context = {
  tx: Prisma.TransactionClient;
  actor: StaffUser;
  rows: ReturnType<typeof normalizeContactRows>;
  batchId: string;
  requestHash: string;
  receipt?: StoredReceipt;
};

/** Shares existing assignment validation; no identity, financial or schema writes. */
export class ContactImportWorkflow {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly assignment: Assignment,
  ) {}

  private async transaction<T>(
    org: string,
    dto: PreviewContactImportDto,
    user: StaffUser,
    action: (context: Context) => Promise<T>,
  ): Promise<T> {
    if (
      user.organizationId !== org ||
      dto.expectedOrganizationId !== org ||
      dto.expectedActorId !== user.id
    )
      throw new ForbiddenException('Organization mismatch');
    if (
      dto.kind !== 'contacts' ||
      !Array.isArray(dto.rows) ||
      !dto.rows.length ||
      dto.rows.length > 200 ||
      Buffer.byteLength(JSON.stringify(dto)) > 80 * 1024
    )
      throw new BadRequestException(
        'Import up to 200 contact rows and 80 KB at a time. Financial opening imports are not enabled.',
      );
    try {
      return await this.tenant.run(
        org,
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'contact-import:' + org}, 0))`;
          await tx.$executeRaw`SELECT id FROM staff WHERE id = ${user.id}::uuid AND organization_id = ${org}::uuid FOR SHARE`;
          const current = await tx.staff.findFirst({
            where: { id: user.id, organizationId: org, isActive: true },
            select: {
              id: true,
              organizationId: true,
              role: true,
              branchId: true,
            },
          });
          if (
            !current ||
            !['org_admin', 'branch_manager'].includes(current.role) ||
            (current.role === 'branch_manager' && !current.branchId)
          )
            throw new ForbiddenException(
              'Current administrator or branch-manager import permission is required',
            );
          const actor: StaffUser = { type: 'staff', ...current };
          const rows = normalizeContactRows(dto.rows);
          const requestHash = importDigest({ version: 1, rows });
          const batchId = contactBatchId(org, actor.id, requestHash);
          const prior = await tx.auditLog.findFirst({
            where: {
              id: batchId,
              organizationId: org,
              actorStaffId: actor.id,
              action: 'customer.import_committed',
            },
            select: { newValue: true },
          });
          let receipt: StoredReceipt | undefined;
          if (prior) {
            const parsed = storedReceipt.safeParse(prior.newValue);
            if (
              !parsed.success ||
              parsed.data.requestHash !== requestHash ||
              JSON.stringify(parsed.data.results.map((row) => row.row)) !==
                JSON.stringify(rows.map((row) => row.row))
            )
              throw new ConflictException(
                'The saved import result requires review',
              );
            receipt = parsed.data;
            const ids = [
              ...new Set(receipt.results.map((row) => row.customerId)),
            ];
            const visible = await tx.customer.count({
              where: {
                organizationId: org,
                id: { in: ids },
                ...(actor.role === 'branch_manager'
                  ? { branchId: actor.branchId }
                  : {}),
              },
            });
            if (visible !== ids.length)
              throw new ConflictException(
                'The saved import result needs review under your current scope',
              );
          }
          return action({ tx, actor, rows, batchId, requestHash, receipt });
        },
        {
          // Waiting importers must see the prior holder's committed receipt.
          // Actor/assignment/contact row locks stabilize the reviewed records.
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          maxWait: 5000,
          timeout: 15000,
        },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2002', 'P2034'].includes(error.code)
      )
        throw new ConflictException(
          'A concurrent change prevented this import. Preview again; no partial success is claimed.',
        );
      throw error;
    }
  }

  private async plan(context: Context) {
    const { tx, actor, rows } = context;
    const org = actor.organizationId;
    const planned: PlannedContactRow[] = [];
    const assignments = new Map<
      string,
      { branchId: string | null; assignedAgentId: string | null }
    >();
    for (const row of rows) {
      if (!row.contact || row.errors.length) {
        planned.push({ ...row, status: 'invalid' });
        continue;
      }
      try {
        const contact = row.contact;
        const key = JSON.stringify([contact.branchId, contact.assignedAgentId]);
        let assignment = assignments.get(key);
        if (!assignment) {
          const selected = await this.assignment(
            tx,
            org,
            {
              branchId: contact.branchId ?? undefined,
              assignedAgentId: contact.assignedAgentId ?? undefined,
            },
            actor,
          );
          assignment = {
            branchId: selected.branchId ?? null,
            assignedAgentId: selected.assignedAgentId ?? null,
          };
          if (assignment.branchId) {
            await tx.$executeRaw`SELECT id FROM branches WHERE id = ${assignment.branchId}::uuid AND organization_id = ${org}::uuid FOR SHARE`;
            const branch = await tx.branch.findFirst({
              where: {
                id: assignment.branchId,
                organizationId: org,
                isActive: true,
              },
              select: { id: true },
            });
            if (!branch)
              throw new BadRequestException('Inactive or unavailable branch');
          }
          assignments.set(key, assignment);
        }
        planned.push({
          ...row,
          contact: { ...contact, ...assignment },
          status: 'new',
        });
      } catch (error) {
        // Only domain validation can be row-level. SQL errors abort the whole transaction.
        if (
          !(error instanceof HttpException) ||
          ![400, 403].includes(error.getStatus())
        )
          throw error;
        planned.push({
          ...row,
          status: 'invalid',
          errors: [
            'Branch or agent assignment is not allowed. Review the selected assignment.',
          ],
        });
      }
    }
    const phones = [
      ...new Set(
        planned.flatMap((row) =>
          row.contact && row.status === 'new' ? [row.contact.phone] : [],
        ),
      ),
    ];
    const existing = phones.length
      ? await tx.$queryRaw<
          (ImportContact & { id: string; isActive: boolean })[]
        >(
          Prisma.sql`SELECT id, full_name AS "fullName", phone, email, address, branch_id AS "branchId", assigned_agent_id AS "assignedAgentId", is_active AS "isActive" FROM customers WHERE organization_id = ${org}::uuid AND phone IN (${Prisma.join(phones)}) ORDER BY id FOR SHARE`,
        )
      : [];
    const first = new Map<string, PlannedContactRow>();
    for (const row of planned) {
      if (!row.contact || row.status !== 'new') continue;
      const prior = first.get(row.contact.phone);
      if (prior?.contact) {
        if (sameContact(row.contact, prior.contact)) {
          row.status = 'duplicate';
          row.duplicateOf = prior.row;
        } else {
          prior.status = 'conflict';
          prior.errors = ['Conflicting rows share a phone identifier.'];
          row.status = 'conflict';
          row.errors = ['Conflicting rows share a phone identifier.'];
        }
        continue;
      }
      first.set(row.contact.phone, row);
      const matching = existing.find(
        (item) => item.phone === row.contact!.phone,
      );
      if (!matching) continue;
      if (
        !matching.isActive ||
        (actor.role === 'branch_manager' &&
          matching.branchId !== actor.branchId) ||
        !sameContact(row.contact, matching)
      ) {
        row.status = 'conflict';
        row.errors = [
          'This phone identifier cannot be imported as a new matching contact. Review existing records within your permitted scope.',
        ];
      } else {
        row.status = 'existing';
        row.customerId = matching.id;
      }
    }
    return {
      batchId: context.batchId,
      kind: 'contacts' as const,
      fingerprint: importDigest({
        batchId: context.batchId,
        requestHash: context.requestHash,
        actor: { id: actor.id, role: actor.role, branchId: actor.branchId },
        planned,
      }),
      rows: planned,
      canCommit: planned.every(
        (row) => !['invalid', 'conflict'].includes(row.status),
      ),
      newCount: planned.filter((row) => row.status === 'new').length,
      skippedCount: planned.filter((row) =>
        ['existing', 'duplicate'].includes(row.status),
      ).length,
    };
  }

  preview(org: string, dto: PreviewContactImportDto, user: StaffUser) {
    return this.transaction(org, dto, user, async (context) => {
      if (context.receipt)
        return {
          batchId: context.batchId,
          kind: 'contacts' as const,
          canCommit: false,
          rows: [] as PlannedContactRow[],
          newCount: 0,
          skippedCount: 0,
          fingerprint: '',
          receipt: response(context.batchId, context.receipt, true),
        };
      return this.plan(context);
    });
  }
  commit(org: string, dto: CommitContactImportDto, user: StaffUser) {
    return this.transaction(org, dto, user, async (context) => {
      if (context.receipt)
        return response(context.batchId, context.receipt, true);
      const plan = await this.plan(context);
      if (!plan.canCommit)
        throw new BadRequestException(
          'No contacts were imported. Correct every invalid or conflicting row and preview again.',
        );
      if (plan.fingerprint !== dto.fingerprint)
        throw new ConflictException(
          'Import data or assignments changed. Review a fresh preview before importing.',
        );
      const results: StoredReceipt['results'] = [];
      const newContacts: Prisma.CustomerCreateManyInput[] = [];
      for (const row of plan.rows) {
        let customerId = row.customerId;
        if (row.status === 'new') {
          customerId = randomUUID();
          newContacts.push({
            id: customerId,
            ...row.contact!,
            organizationId: org,
            isActive: true,
            portalAccessEnabled: false,
          });
        } else if (row.status === 'duplicate')
          customerId = results.find(
            (item) => item.row === row.duplicateOf,
          )?.customerId;
        if (!customerId)
          throw new ConflictException(
            'Import result could not be established; no partial success is claimed',
          );
        results.push({
          row: row.row,
          customerId,
          status:
            row.status === 'new'
              ? 'created'
              : row.status === 'duplicate'
                ? 'duplicate'
                : 'existing',
        });
      }
      for (let offset = 0; offset < newContacts.length; offset += 50) {
        const batch = newContacts.slice(offset, offset + 50);
        const inserted = await context.tx.customer.createMany({
          data: batch,
          skipDuplicates: false,
        });
        if (inserted.count !== batch.length)
          throw new ConflictException(
            'The full import could not be established; no partial success is claimed',
          );
      }
      const receipt: StoredReceipt = {
        version: 1,
        requestHash: context.requestHash,
        committedAt: new Date().toISOString(),
        results,
      };
      await context.tx.auditLog.create({
        data: {
          id: context.batchId,
          organizationId: org,
          actorStaffId: context.actor.id,
          action: 'customer.import_committed',
          entityType: 'customer_import',
          entityId: context.batchId,
          newValue: receipt,
        },
      });
      return response(context.batchId, receipt, false);
    });
  }
}
