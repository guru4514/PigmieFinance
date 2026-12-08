import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  Logger,
  HttpException,
} from '@nestjs/common';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { PrismaService } from '../../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { CreateCollectionDto, QueryCollectionDto } from './dto/collection.dto';
import { Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import type { AuthenticatedUser } from '../../common/types/request-user.type';
import { businessDate } from '../loans/utils/date.util';
import {
  allocateComponents,
  paidComponents,
} from '../loans/utils/component-accounting.util';
import {
  assertSupportedFinancialTerms,
  assertScheduleMatchesFinancialTerms,
} from '../loans/utils/financial-terms.util';

@Injectable()
export class CollectionsService {
  private readonly logger = new Logger(CollectionsService.name);

  constructor(
    private tenantPrisma: TenantPrismaService,
    private prisma: PrismaService,
    private emailService: EmailService,
  ) {}

  private parseCalendarDate(value: string, fieldName: string): Date {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException(`${fieldName} must use YYYY-MM-DD format`);
    }
    const parsed = new Date(`${value}T00:00:00.000Z`);
    if (
      !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== value
    ) {
      throw new BadRequestException(`Invalid ${fieldName}`);
    }
    return parsed;
  }

  async getDueToday(
    organizationId: string,
    user: AuthenticatedUser,
    date?: string,
  ) {
    if (
      user.type !== 'staff' ||
      user.organizationId !== organizationId ||
      (user.role === 'branch_manager' && !user.branchId)
    )
      throw new ForbiddenException('Scoped staff access is required');
    const targetDate =
      date !== undefined
        ? (() => {
            this.parseCalendarDate(date, 'date');
            return date;
          })()
        : (() => {
            // Use IST date string
            const istOffset = 5.5 * 60 * 60 * 1000;
            return new Date(Date.now() + istOffset).toISOString().split('T')[0];
          })();
    // For @db.Date columns, Prisma uses midnight UTC internally
    const todayDate = new Date(targetDate + 'T00:00:00.000Z');
    return this.tenantPrisma.run(organizationId, async (tx) => {
      // Build loan filter
      const loanWhere: Prisma.LoanWhereInput = {
        organizationId,
      };
      if (user.role === 'agent') {
        loanWhere.assignedAgentId = user.id;
      } else if (user.role === 'branch_manager' && user.branchId) {
        loanWhere.customer = { branchId: user.branchId };
      }

      const paymentWhere: Prisma.CollectionWhereInput = {
        collectionDate: todayDate,
        status: { in: ['recorded', 'verified'] },
        ...(user.role === 'agent' ? { collectedById: user.id } : {}),
      };
      // Keep same-day payments visible after the last due is paid or the loan closes.
      // Both paths retain the exact current tenant/assignment/branch scope.
      const loans = await tx.loan.findMany({
        where: {
          ...loanWhere,
          OR: [
            {
              status: { in: ['active', 'defaulted'] },
              schedule: {
                some: {
                  dueDate: { lte: todayDate },
                  status: { in: ['pending', 'partially_paid', 'overdue'] },
                },
              },
            },
            { collections: { some: paymentWhere } },
          ],
        },
        include: {
          customer: {
            select: { id: true, fullName: true, phone: true, address: true },
          },
          schedule: {
            where: {
              dueDate: { lte: todayDate },
              status: { in: ['pending', 'partially_paid', 'overdue'] },
            },
            orderBy: { installmentNumber: 'asc' },
          },
          collections: { where: paymentWhere },
        },
      });

      return loans.map((loan) => {
        // Today's expected installment (only schedule items due exactly today)
        const todayItems = loan.schedule.filter((s) => {
          const dueStr = new Date(s.dueDate).toISOString().split('T')[0];
          return dueStr === targetDate;
        });
        const overdueItems = loan.schedule.filter((s) => {
          const dueStr = new Date(s.dueDate).toISOString().split('T')[0];
          return dueStr < targetDate;
        });

        // Amount expected today (just today's installments)
        const todayExpected = todayItems.reduce(
          (sum, s) =>
            sum +
            new Prisma.Decimal(s.dueAmount.toString())
              .minus(s.paidAmount.toString())
              .toNumber(),
          0,
        );

        // Total overdue from past days (separate from today's expected)
        const overdueAmount = overdueItems.reduce(
          (sum, s) =>
            sum +
            new Prisma.Decimal(s.dueAmount.toString())
              .minus(s.paidAmount.toString())
              .toNumber(),
          0,
        );

        // Amount actually collected TODAY for this loan
        const collectedToday = loan.collections
          .reduce((sum, c) => sum.plus(c.amount), new Prisma.Decimal(0))
          .toNumber();

        // Visited = any collection was made today
        const visitedToday = loan.collections.length > 0;

        return {
          loanId: loan.id,
          loanCode: loan.loanCode,
          customer: loan.customer,
          installmentAmount: loan.installmentAmount,
          // Today's expected amount
          todayExpected: Math.round(todayExpected * 100) / 100,
          // Overdue from past days
          overdueAmount: Math.round(overdueAmount * 100) / 100,
          // Total remaining (today + overdue)
          totalRemaining:
            Math.round((todayExpected + overdueAmount) * 100) / 100,
          // Amount collected on this specific day
          collectedToday: Math.round(collectedToday * 100) / 100,
          // Whether the agent visited (collected anything) today
          visitedToday,
          // Schedule detail items
          dueItems: loan.schedule.map((s) => ({
            scheduleId: s.id,
            installmentNumber: s.installmentNumber,
            dueDate: s.dueDate,
            dueAmount: s.dueAmount,
            paidAmount: s.paidAmount,
            remaining: new Prisma.Decimal(s.dueAmount.toString()).minus(
              s.paidAmount.toString(),
            ),
            status: s.status,
          })),
        };
      });
    });
  }

  async recordCollection(
    organizationId: string,
    staffId: string,
    dto: CreateCollectionDto,
  ) {
    if (
      !Number.isFinite(dto.amount) ||
      dto.amount <= 0 ||
      dto.amount > 9999999999.99 ||
      !new Prisma.Decimal(dto.amount).equals(
        new Prisma.Decimal(dto.amount).toDecimalPlaces(2),
      )
    ) {
      throw new BadRequestException(
        'Payment must be positive with at most two decimal places',
      );
    }
    const collectionDate = this.parseCalendarDate(
      dto.collectionDate,
      'collectionDate',
    );
    const collectedAt = new Date(dto.collectedAt);
    if (!Number.isFinite(collectedAt.getTime())) {
      throw new BadRequestException('Invalid collectedAt timestamp');
    }
    const result = await this.tenantPrisma.run(
      organizationId,
      async (tx) => {
        await tx.$executeRaw`SELECT 1 FROM staff WHERE id = ${staffId}::uuid AND organization_id = ${organizationId}::uuid FOR SHARE`;
        const actor = await tx.staff.findFirst({
          where: { id: staffId, organizationId, isActive: true },
        });
        if (
          !actor ||
          !['org_admin', 'branch_manager', 'agent'].includes(actor.role) ||
          (actor.role === 'branch_manager' && !actor.branchId)
        )
          throw new ForbiddenException('Payment recording is not permitted');
        await tx.$executeRaw`SELECT c.id FROM customers c JOIN loans l ON l.customer_id = c.id WHERE l.id = ${dto.loanId}::uuid AND l.organization_id = ${organizationId}::uuid AND c.organization_id = ${organizationId}::uuid FOR SHARE OF c`;
        await tx.$executeRaw`SELECT 1 FROM loans WHERE id = ${dto.loanId}::uuid AND organization_id = ${organizationId}::uuid FOR UPDATE`;
        const existing = await tx.collection.findFirst({
          where: {
            clientGeneratedId: dto.clientGeneratedId,
            organizationId,
            collectedById: staffId,
          },
        });
        if (existing) {
          if (
            existing.loanId !== dto.loanId ||
            !existing.amount.equals(dto.amount) ||
            existing.collectionDate.toISOString().slice(0, 10) !==
              dto.collectionDate ||
            existing.collectionMethod !== dto.collectionMethod
          ) {
            throw new ConflictException(
              'Payment identifier was already used with different details',
            );
          }
          return { status: 'duplicate', collection: existing, customer: null };
        }
        if (dto.photoUrl)
          throw new BadRequestException(
            'Attach collection evidence through private documents after payment confirmation',
          );
        const loan = await tx.loan.findFirst({
          where: {
            id: dto.loanId,
            organizationId,
            status: { in: ['active', 'defaulted'] },
            ...(actor.role === 'agent' ? { assignedAgentId: actor.id } : {}),
            ...(actor.role === 'branch_manager'
              ? { customer: { branchId: actor.branchId } }
              : {}),
          },
          include: {
            customer: { select: { id: true, email: true, fullName: true } },
          },
        });
        if (!loan)
          throw new NotFoundException('Loan not found or not active/defaulted');
        const clientId = dto.clientGeneratedId.toUpperCase();
        assertSupportedFinancialTerms(loan.financialTerms);
        if (
          loan.outstandingBalance.lt(0) ||
          !loan.totalPayable
            .minus(loan.totalCollected)
            .equals(loan.outstandingBalance)
        )
          throw new BadRequestException(
            'Loan balances require reconciliation before recording a payment',
          );
        const receiptNumber = `RCP-${dto.collectionDate.replace(/-/g, '')}-${clientId}`;
        // A foreign/mismatched unique identifier fails closed; never query inside an aborted PostgreSQL transaction.
        const collection = await tx.collection.create({
          data: {
            clientGeneratedId: dto.clientGeneratedId,
            organizationId,
            loanId: dto.loanId,
            customerId: loan.customer.id,
            collectedById: staffId,
            amount: dto.amount,
            collectionDate,
            collectedAt,
            collectionMethod: dto.collectionMethod,
            receiptNumber,
            latitude: dto.latitude,
            longitude: dto.longitude,
            photoUrl: dto.photoUrl,
            notes: dto.notes,
            status: 'recorded',
          },
        });
        const allocations = await this.applyToSchedule(
          tx,
          dto.loanId,
          dto.amount,
          loan.outstandingBalance,
          loan.financialTerms,
        );
        await tx.collection.update({
          where: { id: collection.id, organizationId },
          data: {
            allocationDetails: {
              version: 1,
              componentVersion: 1,
              rows: allocations,
            },
          },
        });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorStaffId: staffId,
            action: 'collection.recorded',
            entityType: 'Collection',
            entityId: collection.id,
            newValue: {
              loanId: dto.loanId,
              clientGeneratedId: dto.clientGeneratedId,
              amount: new Prisma.Decimal(dto.amount).toFixed(2),
              collectionDate: dto.collectionDate,
              collectionMethod: dto.collectionMethod,
            },
          },
        });
        return { status: 'created', collection, customer: loan.customer };
      },
      { retryIdempotent: true },
    );
    // Deliver only after commit; a mail outage cannot roll back a saved payment.
    if (result.customer?.email && result.collection.receiptNumber) {
      try {
        await this.emailService.sendPaymentConfirmation(
          result.customer.email,
          dto.amount.toString(),
          result.collection.receiptNumber,
          result.customer.fullName,
        );
      } catch {
        this.logger.warn('Payment confirmation email failed');
      }
    }
    return { status: result.status, collection: result.collection };
  }

  async syncCollections(
    organizationId: string,
    staffId: string,
    collections: CreateCollectionDto[],
  ) {
    const results: Array<{
      clientGeneratedId: string;
      status: string;
      error?: string;
    }> = [];

    for (const dto of collections) {
      try {
        const result = await this.recordCollection(
          organizationId,
          staffId,
          dto,
        );
        results.push({
          clientGeneratedId: dto.clientGeneratedId,
          status: result.status,
        });
      } catch (error) {
        results.push({
          clientGeneratedId: dto.clientGeneratedId,
          status: 'error',
          error:
            error instanceof HttpException && error.getStatus() < 500
              ? error.message
              : 'Payment could not be confirmed. Retry with the same payment identifier.',
        });
      }
    }

    return { results };
  }

  async reverseCollection(
    organizationId: string,
    collectionId: string,
    staffId: string,
    reason: string,
  ) {
    return this.tenantPrisma.run(organizationId, async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM staff WHERE id = ${staffId}::uuid AND organization_id = ${organizationId}::uuid FOR SHARE`;
      const actor = await tx.staff.findFirst({
        where: { id: staffId, organizationId, isActive: true },
      });
      if (
        !actor ||
        !['org_admin', 'branch_manager'].includes(actor.role) ||
        (actor.role === 'branch_manager' && !actor.branchId)
      )
        throw new ForbiddenException('Payment reversal is not permitted');
      const candidate = await tx.collection.findFirst({
        where: {
          id: collectionId,
          organizationId,
          ...(actor.role === 'branch_manager'
            ? { customer: { branchId: actor.branchId } }
            : {}),
        },
        select: { loanId: true },
      });
      if (!candidate) throw new NotFoundException('Collection not found');
      await tx.$executeRaw`SELECT c.id FROM customers c JOIN loans l ON l.customer_id = c.id WHERE l.id = ${candidate.loanId}::uuid AND l.organization_id = ${organizationId}::uuid AND c.organization_id = ${organizationId}::uuid FOR SHARE OF c`;
      await tx.$executeRaw`SELECT 1 FROM loans WHERE id = ${candidate.loanId}::uuid AND organization_id = ${organizationId}::uuid FOR UPDATE`;
      const collection = await tx.collection.findFirst({
        where: {
          id: collectionId,
          organizationId,
          status: 'recorded',
          ...(actor.role === 'branch_manager'
            ? { customer: { branchId: actor.branchId } }
            : {}),
        },
      });
      if (!collection) {
        throw new NotFoundException('Collection not found or already reversed');
      }
      const loan = await tx.loan.findFirst({
        where: { id: collection.loanId, organizationId },
        select: { status: true },
      });
      if (loan?.status === 'written_off') {
        throw new BadRequestException(
          'Cannot reverse a payment on a written-off loan',
        );
      }
      if (collection.notes === 'Pre-closure payment') {
        throw new BadRequestException(
          'Early-closure payments require a settlement adjustment, not a regular reversal',
        );
      }
      if (
        await tx.loanSchedule.count({
          where: { loanId: collection.loanId, status: 'waived' },
        })
      ) {
        throw new BadRequestException(
          'This loan requires settlement reconciliation before reversing a payment',
        );
      }

      const updated = await tx.collection.update({
        where: { id: collectionId, organizationId, status: 'recorded' },
        data: {
          status: 'reversed',
          reversedReason: reason,
          reversedById: staffId,
          reversedAt: new Date(),
        },
      });

      // Recalculate schedule after reversal — the sync_loan_totals trigger handles loan totals
      // but we need to undo the schedule allocation
      await this.reverseScheduleAllocation(
        tx,
        collection.loanId,
        Number(collection.amount),
        collection.allocationDetails,
      );
      await tx.auditLog.create({
        data: {
          organizationId,
          actorStaffId: staffId,
          action: 'collection.reversed',
          entityType: 'Collection',
          entityId: collectionId,
          oldValue: { status: 'recorded' },
          newValue: {
            status: 'reversed',
            loanId: collection.loanId,
            amount: collection.amount.toFixed(2),
            collectionDate: collection.collectionDate
              .toISOString()
              .slice(0, 10),
            collectionMethod: collection.collectionMethod,
            reasonProvided: !!reason.trim(),
          },
        },
      });

      return updated;
    });
  }

  async findAll(
    organizationId: string,
    query: QueryCollectionDto,
    user: AuthenticatedUser,
  ) {
    if (
      user.type !== 'staff' ||
      user.organizationId !== organizationId ||
      (user.role === 'branch_manager' && !user.branchId)
    )
      throw new ForbiddenException('Scoped staff access is required');
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException('Invalid pagination parameters');
    }
    const skip = (page - 1) * limit;

    let parsedDateFrom: Date | undefined;
    let parsedDateTo: Date | undefined;
    if (query.dateFrom !== undefined) {
      parsedDateFrom = new Date(query.dateFrom);
      if (!Number.isFinite(parsedDateFrom.getTime())) {
        throw new BadRequestException('Invalid dateFrom filter');
      }
    }
    if (query.dateTo !== undefined) {
      parsedDateTo = new Date(query.dateTo);
      if (!Number.isFinite(parsedDateTo.getTime())) {
        throw new BadRequestException('Invalid dateTo filter');
      }
    }

    return this.tenantPrisma.run(organizationId, async (tx) => {
      const where: Prisma.CollectionWhereInput = { organizationId };
      if (query.loanId) where.loanId = query.loanId;

      if (user.role === 'agent') {
        where.collectedById = user.id;
      } else if (user.role === 'branch_manager' && user.branchId) {
        where.customer = { branchId: user.branchId };
        if (query.agentId) where.collectedById = query.agentId;
      } else if (query.agentId) {
        where.collectedById = query.agentId;
      }

      if (parsedDateFrom || parsedDateTo) {
        where.collectionDate = {
          ...(parsedDateFrom ? { gte: parsedDateFrom } : {}),
          ...(parsedDateTo ? { lte: parsedDateTo } : {}),
        };
      }

      const [data, total] = await Promise.all([
        tx.collection.findMany({
          where,
          skip,
          take: limit,
          orderBy: { collectedAt: 'desc' },
          include: {
            customer: { select: { id: true, fullName: true } },
            loan: { select: { id: true, loanCode: true } },
            collectedBy: { select: { id: true, fullName: true } },
          },
        }),
        tx.collection.count({ where }),
      ]);

      return {
        data,
        meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
      };
    });
  }

  async generateReceipt(
    organizationId: string,
    collectionId: string,
  ): Promise<Buffer> {
    return this.tenantPrisma.run(organizationId, async (tx) => {
      const collection = await tx.collection.findFirst({
        where: { id: collectionId, organizationId },
        include: {
          customer: true,
          loan: true,
          collectedBy: true,
        },
      });

      if (!collection) {
        throw new NotFoundException('Collection not found');
      }

      return new Promise<Buffer>((resolve, reject) => {
        const doc = new PDFDocument();
        const buffers: Buffer[] = [];

        doc.on('data', buffers.push.bind(buffers));
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.on('error', reject);

        doc
          .fontSize(20)
          .text(
            collection.status === 'reversed'
              ? 'Reversed payment record'
              : 'Server-recorded payment receipt',
            { align: 'center' },
          );
        if (collection.status === 'reversed')
          doc
            .fontSize(12)
            .text(
              'This payment was reversed. This record is not proof of an active payment.',
            );
        doc.moveDown();
        doc.fontSize(12).text(`Organization ID: ${organizationId}`);
        doc.text(`Receipt ID (Collection ID): ${collection.id}`);
        if (collection.receiptNumber)
          doc.text(`Server receipt number: ${collection.receiptNumber}`);
        doc.text(`Loan reference: ${collection.loanId}`);
        doc.text(
          `Collection date: ${collection.collectionDate.toISOString().slice(0, 10)}`,
        );
        doc.text(`Method: ${collection.collectionMethod}`);
        doc.text(`Status: ${collection.status}`);
        doc.text(`Date and Time: ${collection.collectedAt.toISOString()}`);
        doc.text(`Customer Name: ${collection.customer.fullName}`);
        doc.text(`Amount recorded (INR): ${collection.amount.toFixed(2)}`);
        doc.text(`Agent Name: ${collection.collectedBy.fullName}`);

        doc.end();
      });
    });
  }

  private async applyToSchedule(
    tx: Prisma.TransactionClient,
    loanId: string,
    amount: number,
    expectedOutstanding: Prisma.Decimal,
    financialTerms: Prisma.JsonValue | undefined,
  ) {
    await tx.$executeRaw`SELECT 1 FROM loan_schedule WHERE loan_id = ${loanId}::uuid FOR UPDATE`;
    let remaining = new Prisma.Decimal(amount.toString());
    const allocations: {
      scheduleId: string;
      amount: string;
      principal: string;
      interest: string;
      fees: string;
    }[] = [];

    // Phase 1: Apply to pending/partially_paid/overdue rows, oldest first
    const rows = await tx.loanSchedule.findMany({
      where: {
        loanId,
        status: { not: 'waived' },
      },
      orderBy: { installmentNumber: 'asc' },
    });
    const scheduledOutstanding = rows.reduce(
      (sum, row) => sum.plus(row.dueAmount.minus(row.paidAmount)),
      new Prisma.Decimal(0),
    );
    assertScheduleMatchesFinancialTerms(financialTerms, rows);
    if (
      !scheduledOutstanding.equals(expectedOutstanding) ||
      rows.some(
        (row) =>
          row.paidAmount.lt(0) ||
          row.paidAmount.gt(row.dueAmount) ||
          row.principalComponent.lt(0) ||
          row.interestComponent.lt(0) ||
          row.dueAmount.lt(
            row.principalComponent.plus(row.interestComponent),
          ) ||
          (row.status === 'paid' && !row.paidAmount.equals(row.dueAmount)),
      )
    )
      throw new BadRequestException(
        'Schedule requires reconciliation before recording a payment',
      );
    // Validate the entire applicable schedule, including rows this payment skips.
    for (const row of rows) paidComponents(row);

    for (const row of rows) {
      if (remaining.lte(0)) break;
      const due = new Prisma.Decimal(row.dueAmount.toString());
      const paid = new Prisma.Decimal(row.paidAmount.toString());
      const owedOnRow = due.minus(paid);
      if (owedOnRow.isZero()) continue;
      if (owedOnRow.lt(0))
        throw new BadRequestException(
          'Schedule requires reconciliation before recording a payment',
        );

      const applied = remaining.lt(owedOnRow) ? remaining : owedOnRow;
      const previous = paidComponents(row);
      const components = allocateComponents(row, applied);
      const newPaid = paid.plus(applied);
      remaining = remaining.minus(applied);
      if (applied.gt(0))
        allocations.push({
          scheduleId: row.id,
          amount: applied.toFixed(2),
          principal: components.principal.toFixed(2),
          interest: components.interest.toFixed(2),
          fees: components.fees.toFixed(2),
        });

      await tx.loanSchedule.update({
        where: { id: row.id },
        data: {
          paidAmount: newPaid,
          paidPrincipal: previous.principal.plus(components.principal),
          paidInterest: previous.interest.plus(components.interest),
          paidFees: previous.fees.plus(components.fees),
          status: newPaid.gte(due) ? 'paid' : 'partially_paid',
        },
      });
    }

    // The ordered query already includes future installments; any remainder is an overpayment.

    if (remaining.toNumber() > 0) {
      throw new BadRequestException(
        `Payment of ₹${amount} exceeds total outstanding. Maximum payable: ₹${amount - remaining.toNumber()}`,
      );
    }

    // Check if loan is fully paid — auto-close
    if (remaining.gte(0)) {
      const unpaid = await tx.loanSchedule.count({
        where: { loanId, status: { not: 'paid' } },
      });
      if (unpaid === 0) {
        await tx.loan.update({
          where: { id: loanId },
          data: { status: 'closed', closedAt: new Date() },
        });
      }
    }
    return allocations;
  }

  private async reverseScheduleAllocation(
    tx: Prisma.TransactionClient,
    loanId: string,
    amount: number,
    allocationDetails?: Prisma.JsonValue,
  ) {
    if (allocationDetails !== null && allocationDetails !== undefined) {
      const invalid = () =>
        new BadRequestException(
          'Saved payment allocation requires reconciliation before reversal',
        );
      if (
        typeof allocationDetails !== 'object' ||
        Array.isArray(allocationDetails) ||
        allocationDetails.version !== 1 ||
        allocationDetails.componentVersion !== 1 ||
        !Array.isArray(allocationDetails.rows)
      )
        throw invalid();
      const allocations: {
        scheduleId: string;
        amount: Prisma.Decimal;
        principal: Prisma.Decimal;
        interest: Prisma.Decimal;
        fees: Prisma.Decimal;
      }[] = [];
      for (const entry of allocationDetails.rows) {
        if (
          !entry ||
          typeof entry !== 'object' ||
          Array.isArray(entry) ||
          typeof entry.scheduleId !== 'string' ||
          !entry.scheduleId ||
          typeof entry.amount !== 'string' ||
          !/^\d+\.\d{2}$/.test(entry.amount) ||
          typeof entry.principal !== 'string' ||
          !/^\d+\.\d{2}$/.test(entry.principal) ||
          typeof entry.interest !== 'string' ||
          !/^\d+\.\d{2}$/.test(entry.interest) ||
          typeof entry.fees !== 'string' ||
          !/^\d+\.\d{2}$/.test(entry.fees)
        )
          throw invalid();
        const value = new Prisma.Decimal(entry.amount);
        const principal = new Prisma.Decimal(entry.principal);
        const interest = new Prisma.Decimal(entry.interest);
        const fees = new Prisma.Decimal(entry.fees);
        if (
          value.lte(0) ||
          !principal.plus(interest).plus(fees).equals(value) ||
          allocations.some((row) => row.scheduleId === entry.scheduleId)
        )
          throw invalid();
        allocations.push({
          scheduleId: entry.scheduleId,
          amount: value,
          principal,
          interest,
          fees,
        });
      }
      if (
        !allocations
          .reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0))
          .equals(amount)
      )
        throw invalid();
      await tx.$executeRaw`SELECT 1 FROM loan_schedule WHERE loan_id = ${loanId}::uuid FOR UPDATE`;
      const rows = await tx.loanSchedule.findMany({
        where: {
          loanId,
          id: { in: allocations.map((entry) => entry.scheduleId) },
          status: { in: ['paid', 'partially_paid', 'overdue'] },
        },
      });
      if (rows.length !== allocations.length) throw invalid();
      const today = businessDate();
      for (const entry of allocations) {
        const row = rows.find((item) => item.id === entry.scheduleId);
        if (!row || row.paidAmount.lt(entry.amount)) throw invalid();
        const components = paidComponents(row);
        if (
          components.principal.lt(entry.principal) ||
          components.interest.lt(entry.interest) ||
          components.fees.lt(entry.fees)
        )
          throw invalid();
        const newPaid = row.paidAmount.minus(entry.amount);
        await tx.loanSchedule.update({
          where: { id: row.id },
          data: {
            paidAmount: newPaid,
            paidPrincipal: components.principal.minus(entry.principal),
            paidInterest: components.interest.minus(entry.interest),
            paidFees: components.fees.minus(entry.fees),
            status:
              row.dueDate < today
                ? 'overdue'
                : newPaid.isZero()
                  ? 'pending'
                  : 'partially_paid',
          },
        });
      }
      await tx.loan.updateMany({
        where: { id: loanId, status: 'closed' },
        data: { status: 'active', closedAt: null },
      });
      return;
    }
    throw new BadRequestException(
      'Historical payment allocation requires reconciliation before reversal',
    );
  }
}
