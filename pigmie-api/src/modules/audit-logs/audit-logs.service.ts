import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { QueryAuditLogsDto } from './dto/audit-log.dto';

const ENTITY_TYPE_ALIASES: Record<string, string[]> = {
  approval: ['approval', 'Approval', 'ApprovalRequest', 'approval_request'],
  approval_request: [
    'approval',
    'Approval',
    'ApprovalRequest',
    'approval_request',
  ],
  approvalrequest: [
    'approval',
    'Approval',
    'ApprovalRequest',
    'approval_request',
  ],
  branch: ['branch', 'Branch'],
  cash_deposit: ['cash_deposit', 'CashDeposit', 'cashdeposit'],
  cashdeposit: ['cash_deposit', 'CashDeposit', 'cashdeposit'],
  collection: ['collection', 'Collection'],
  customer: ['customer', 'Customer', 'customer_import'],
  customer_import: ['customer_import', 'customer', 'Customer'],
  document: ['document', 'Document'],
  loan: ['loan', 'Loan'],
  loan_product: ['loan_product', 'LoanProduct', 'loanproduct'],
  loanproduct: ['loan_product', 'LoanProduct', 'loanproduct'],
  organization: ['organization', 'Organization'],
  staff: ['staff', 'Staff'],
};

function parseAuditDateFilter(
  value: string,
  isEnd: boolean,
): { bound: Date; exclusive: boolean } {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const utc = new Date(Date.UTC(year, month - 1, day));
    if (
      utc.getUTCFullYear() !== year ||
      utc.getUTCMonth() !== month - 1 ||
      utc.getUTCDate() !== day
    ) {
      throw new BadRequestException('Invalid date filter');
    }
    if (isEnd) {
      return {
        bound: new Date(Date.UTC(year, month - 1, day + 1)),
        exclusive: true,
      };
    }
    return { bound: utc, exclusive: false };
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException('Invalid date filter');
  }
  return { bound: parsed, exclusive: false };
}

@Injectable()
export class AuditLogsService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  async findAll(
    organizationId: string,
    query: QueryAuditLogsDto,
    staffId: string,
  ) {
    const {
      page = 1,
      limit = 20,
      action,
      entityType,
      dateFrom,
      dateTo,
    } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.AuditLogWhereInput = { organizationId };

    const trimmedAction = action?.trim();
    if (trimmedAction) {
      where.action = trimmedAction;
    }

    const trimmedEntityType = entityType?.trim();
    if (trimmedEntityType) {
      const aliases = ENTITY_TYPE_ALIASES[trimmedEntityType.toLowerCase()];
      where.entityType = aliases
        ? { in: aliases }
        : { equals: trimmedEntityType, mode: 'insensitive' };
    }

    if (dateFrom || dateTo) {
      const createdAt: Prisma.DateTimeFilter = {};
      const fromFilter = dateFrom
        ? parseAuditDateFilter(dateFrom, false)
        : null;
      const toFilter = dateTo ? parseAuditDateFilter(dateTo, true) : null;

      if (fromFilter && toFilter) {
        const invalidRange = toFilter.exclusive
          ? fromFilter.bound >= toFilter.bound
          : fromFilter.bound > toFilter.bound;
        if (invalidRange) {
          throw new BadRequestException('dateFrom cannot be after dateTo');
        }
      }

      if (fromFilter) createdAt.gte = fromFilter.bound;
      if (toFilter) {
        if (toFilter.exclusive) {
          createdAt.lt = toFilter.bound;
        } else {
          createdAt.lte = toFilter.bound;
        }
      }
      where.createdAt = createdAt;
    }

    return this.tenantPrisma.run(organizationId, async (tx) => {
      await tx.$executeRaw`SELECT id FROM staff WHERE id = ${staffId}::uuid AND organization_id = ${organizationId}::uuid FOR SHARE`;
      const actor = await tx.staff.findFirst({
        where: {
          id: staffId,
          organizationId,
          role: 'org_admin',
          isActive: true,
        },
        select: { id: true },
      });
      if (!actor) throw new ForbiddenException('Audit access is not permitted');
      const [data, total] = await Promise.all([
        tx.auditLog.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          include: {
            actorStaff: {
              select: {
                fullName: true,
              },
            },
          },
        }),
        tx.auditLog.count({ where }),
      ]);

      return {
        data,
        meta: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      };
    });
  }
}
