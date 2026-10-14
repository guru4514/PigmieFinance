import { OperationJobService } from '../operations/operation-job.service';
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { businessDate } from '../loans/utils/date.util';

@Injectable()
export class ScheduledTasksService {
  private readonly logger = new Logger(ScheduledTasksService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private readonly operations: OperationJobService = new OperationJobService(
      prisma,
    ),
  ) {}

  @Cron('0 1 * * *', { timeZone: 'Asia/Kolkata', waitForCompletion: true })
  async markOverdueInstallments(now = new Date()) {
    try {
      await this.operations.run('overdue_installments', () =>
        this.processOverdue(now),
      );
    } catch {
      this.logger.error(
        'Overdue processing or its operational evidence failed',
      );
    }
  }

  private async processOverdue(now: Date) {
    let processed = 0;
    let failed = 0;
    const today = businessDate(now);
    const threshold = new Date(today.getTime() - 90 * 86400000);
    const organizations = await this.prisma.$queryRaw<
      { id: string }[]
    >`SELECT id FROM public.runtime_active_organization_ids()`;
    for (const organization of organizations) {
      try {
        const loans = await this.tenantPrisma.run(organization.id, (tx) =>
          tx.loan.findMany({
            where: {
              organizationId: organization.id,
              status: { in: ['active', 'defaulted'] },
              schedule: {
                some: {
                  dueDate: { lt: today },
                  status: { in: ['pending', 'partially_paid', 'overdue'] },
                },
              },
            },
            select: { id: true },
          }),
        );
        for (const candidate of loans) {
          try {
            await this.tenantPrisma.run(
              organization.id,
              async (tx) => {
                // Collection posting, reversal and pre-closure acquire this same lock first.
                await tx.$executeRaw`SELECT 1 FROM loans WHERE id = ${candidate.id}::uuid AND organization_id = ${organization.id}::uuid FOR UPDATE`;
                const loan = await tx.loan.findFirst({
                  where: {
                    id: candidate.id,
                    organizationId: organization.id,
                    status: { in: ['active', 'defaulted'] },
                  },
                });
                if (!loan) return;
                const rows = await tx.loanSchedule.findMany({
                  where: {
                    loanId: loan.id,
                    dueDate: { lt: today },
                    status: { in: ['pending', 'partially_paid', 'overdue'] },
                  },
                  orderBy: { installmentNumber: 'asc' },
                });
                const markers = await tx.auditLog.findMany({
                  where: {
                    organizationId: organization.id,
                    action: 'loan_schedule.overdue',
                    entityType: 'LoanSchedule',
                    entityId: { in: rows.map((row) => row.id) },
                  },
                  select: { entityId: true },
                });
                const marked = new Set(
                  markers.map((marker) => marker.entityId),
                );
                for (const row of rows) {
                  if (row.paidAmount.gte(row.dueAmount)) {
                    await tx.loanSchedule.update({
                      where: { id: row.id },
                      data: { status: 'paid' },
                    });
                    continue;
                  }
                  // Defaulted loans still receive payments and acquire new overdue rows.
                  // Retain their classification while repairing stale paid row statuses.
                  if (row.status === 'overdue') continue;
                  const marker = marked.has(row.id);
                  // Preserve evidence of legacy fees even when an old job wrote no audit marker.
                  const existingFee = row.dueAmount.gt(
                    row.principalComponent.plus(row.interestComponent),
                  );
                  // Product settings are mutable and are not a loan contract.
                  // Keep classification operational, but never invent new debt
                  // until versioned terms and their accounting are implemented.
                  const fee = new Prisma.Decimal(0);
                  await tx.loanSchedule.update({
                    where: { id: row.id },
                    data: { status: 'overdue', dueAmount: { increment: fee } },
                  });
                  if (!marker) {
                    await tx.auditLog.create({
                      data: {
                        organizationId: organization.id,
                        actorStaffId: null,
                        action: 'loan_schedule.overdue',
                        entityType: 'LoanSchedule',
                        entityId: row.id,
                        newValue: {
                          previousStatus: row.status,
                          fee: fee.toString(),
                          legacyFeeDetected: existingFee,
                          feePolicy: 'disabled_pending_versioned_terms',
                        },
                        ipAddress: null,
                        userAgent: 'Pigmie scheduled job',
                      },
                    });
                  }
                }
                const severelyOverdue = await tx.loanSchedule.count({
                  where: {
                    loanId: loan.id,
                    status: 'overdue',
                    dueDate: { lt: threshold },
                  },
                });
                if (loan.status === 'active' && severelyOverdue > 0) {
                  await tx.loan.update({
                    where: { id: loan.id },
                    data: { status: 'defaulted' },
                  });
                  await tx.auditLog.create({
                    data: {
                      organizationId: organization.id,
                      actorStaffId: null,
                      action: 'loan.defaulted',
                      entityType: 'Loan',
                      entityId: loan.id,
                      newValue: {
                        reason: 'Exceeded 90 days overdue threshold',
                      },
                      ipAddress: null,
                      userAgent: 'Pigmie scheduled job',
                    },
                  });
                }
              },
              { timeout: 60000 },
            );
            processed++;
          } catch {
            failed++;
            this.logger.error('Overdue processing failed for a loan');
          }
        }
      } catch {
        failed++;
        this.logger.error('Overdue processing failed for an organization');
      }
    }
    return { processed, failed };
  }

  // Retained for callers, but no scheduled deletion: these records include fee idempotency evidence.
  archiveOldAuditLogs(): void {
    this.logger.warn(
      'Audit deletion is disabled until a verified archival and retention policy is configured',
    );
  }
}
