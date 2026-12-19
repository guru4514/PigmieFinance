import {
  Injectable,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { Prisma } from '@prisma/client';
import {
  OverdueQueryDto,
  CollectionEfficiencyQueryDto,
} from './dto/query-reports.dto';
import {
  AuthenticatedUser,
  StaffUser,
} from '../../common/types/request-user.type';
import { businessDate } from '../loans/utils/date.util';

@Injectable()
export class ReportsService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  private sumMoney(values: Prisma.Decimal[]): Prisma.Decimal {
    if (values.some((value) => !value.isFinite() || value.lt(0))) {
      throw new BadRequestException('Report balances require reconciliation');
    }
    return values.reduce(
      (sum, value) => sum.plus(value),
      new Prisma.Decimal(0),
    );
  }

  private riskFraction(value: Prisma.Decimal | null | undefined): number {
    if (value == null) return 0;
    if (!value.isFinite() || value.lt(0) || value.gt(1)) {
      throw new BadRequestException('Report balances require reconciliation');
    }
    return value.toNumber();
  }

  private async resolveStaff(
    tx: Prisma.TransactionClient,
    organizationId: string,
    user: AuthenticatedUser,
  ): Promise<StaffUser> {
    if (user.type !== 'staff' || user.organizationId !== organizationId)
      throw new ForbiddenException();
    // Keep role/deactivation changes serialized with the data returned below.
    await tx.$queryRaw`SELECT id FROM staff WHERE id = ${user.id}::uuid AND organization_id = ${organizationId}::uuid FOR SHARE`;
    const staff = await tx.staff.findUnique({
      where: { id: user.id, organizationId, isActive: true },
      select: { id: true, role: true, branchId: true },
    });
    if (!staff || (staff.role === 'branch_manager' && !staff.branchId))
      throw new ForbiddenException('Staff report scope is unavailable');
    return { ...staff, type: 'staff', organizationId };
  }

  private requireManagementReport(staff: StaffUser) {
    if (!['org_admin', 'branch_manager', 'accountant'].includes(staff.role))
      throw new ForbiddenException('Report scope is unavailable');
  }

  private sanitizeCsvField(field: string): string {
    let sanitized = String(field ?? '');
    // Prevent formula injection
    if (/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(sanitized)) {
      sanitized = "'" + sanitized;
    }
    // Escape quotes and wrap in quotes
    return '"' + sanitized.replace(/"/g, '""') + '"';
  }

  async getDashboardSummary(organizationId: string, user: AuthenticatedUser) {
    return this.tenantPrisma.run(
      organizationId,
      async (tx) => {
        const now = new Date();
        const todayDate = businessDate(now);
        const istDateStr = todayDate.toISOString().slice(0, 10);
        const monthStartStr = istDateStr.slice(0, 7) + '-01';
        const monthStartDate = new Date(monthStartStr + 'T00:00:00.000Z');

        // 1. Get staff scoping rules
        const staff = await this.resolveStaff(tx, organizationId, user);
        const isAgent = staff.role === 'agent';
        const isBranchManager = staff.role === 'branch_manager';

        const loanWhere: Prisma.LoanWhereInput = {
          organizationId,
          status: 'active',
        };
        const collectionTodayWhere: Prisma.CollectionWhereInput = {
          organizationId,
          collectionDate: todayDate,
          status: { in: ['recorded', 'verified'] },
        };
        const collectionMonthWhere: Prisma.CollectionWhereInput = {
          organizationId,
          collectionDate: { gte: monthStartDate, lte: todayDate },
          status: { in: ['recorded', 'verified'] },
        };

        if (isAgent && staff?.id) {
          loanWhere.assignedAgentId = staff.id;
          collectionTodayWhere.collectedById = staff.id;
          collectionMonthWhere.collectedById = staff.id;
        } else if (isBranchManager && staff?.branchId) {
          loanWhere.customer = { branchId: staff.branchId };
          collectionTodayWhere.loan = {
            customer: { branchId: staff.branchId },
          };
          collectionMonthWhere.loan = {
            customer: { branchId: staff.branchId },
          };
        }
        const repaymentLoanWhere: Prisma.LoanWhereInput = {
          ...loanWhere,
          status: { in: ['active', 'defaulted'] },
        };

        const [
          activeLoansCount,
          activeLoans,
          collectionsToday,
          collectionsThisMonth,
          dueTodaySchedules,
          overdueCount,
        ] = await Promise.all([
          tx.loan.count({ where: loanWhere }),
          tx.loan.findMany({ where: repaymentLoanWhere }),
          tx.collection.findMany({ where: collectionTodayWhere }),
          tx.collection.aggregate({
            where: collectionMonthWhere,
            _sum: { amount: true },
          }),
          tx.loanSchedule.findMany({
            where: {
              loan: {
                ...loanWhere,
                status: { in: ['active', 'defaulted', 'closed'] },
              },
              dueDate: todayDate, // Exact date match for @db.Date
              status: { not: 'waived' },
            },
          }),
          tx.loan.count({
            where: {
              ...repaymentLoanWhere,
              outstandingBalance: { gt: 0 },
              schedule: {
                some: {
                  dueDate: { lt: todayDate },
                  dueAmount: { gt: tx.loanSchedule.fields.paidAmount },
                  status: { in: ['pending', 'partially_paid', 'overdue'] },
                },
              },
            },
          }),
        ]);

        const totalOutstanding = this.sumMoney(
          activeLoans.map((loan) => loan.outstandingBalance),
        ).toNumber();
        const collectedToday = this.sumMoney(
          collectionsToday.map((col) => col.amount),
        ).toNumber();
        const scheduledDue = this.sumMoney(
          dueTodaySchedules.map((row) => row.dueAmount),
        );
        const paidTowardDue = this.sumMoney(
          dueTodaySchedules.map((row) => row.paidAmount),
        );
        if (dueTodaySchedules.some((row) => row.paidAmount.gt(row.dueAmount))) {
          throw new BadRequestException(
            'Report balances require reconciliation',
          );
        }
        const dueToday = scheduledDue.minus(paidTowardDue).toNumber();
        const thisMonthCollection = this.sumMoney([
          collectionsThisMonth._sum.amount ?? new Prisma.Decimal(0),
        ]).toNumber();
        const collectionEfficiency = scheduledDue.gt(0)
          ? paidTowardDue
              .div(scheduledDue)
              .mul(100)
              .toDecimalPlaces(0)
              .toNumber()
          : 0;

        const parStats = await tx.$queryRaw<
          { par_30: Prisma.Decimal | null }[]
        >`
        select
          sum(case when overdue_days > 30 then l.outstanding_balance else 0 end) / nullif(sum(l.outstanding_balance), 0) as par_30
        from "loans" l
        ${staff.role === 'branch_manager' && staff.branchId ? Prisma.sql`join "customers" c on c.id = l.customer_id and c.organization_id = l.organization_id` : Prisma.empty}
        join lateral (
          select coalesce(max(${todayDate}::date - s.due_date), 0) as overdue_days
          from "loan_schedule" s
          where s.loan_id = l.id and s.status in ('pending', 'partially_paid', 'overdue') and s.due_amount > s.paid_amount
        ) x on true
        where l.status in ('active', 'defaulted') and l.organization_id = ${organizationId}::uuid
        ${staff.role === 'branch_manager' && staff.branchId ? Prisma.sql`and c.branch_id = ${staff.branchId}::uuid` : Prisma.empty}
        ${staff.role === 'agent' ? Prisma.sql`and l.assigned_agent_id = ${staff.id}::uuid` : Prisma.empty}
      `;
        const portfolioAtRisk30 = this.riskFraction(parStats[0]?.par_30);

        return {
          activeLoans: activeLoansCount,
          totalOutstanding,
          collectedToday,
          dueToday,
          collectionEfficiency,
          scheduledDueToday: scheduledDue.toNumber(),
          paidTowardDueToday: paidTowardDue.toNumber(),
          thisMonthCollection,
          overdueCount,
          portfolioAtRisk30,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async getOverdue(
    organizationId: string,
    query: OverdueQueryDto,
    user: AuthenticatedUser,
  ) {
    return this.tenantPrisma.run(organizationId, async (tx) => {
      const page = query.page || 1;
      const limit = query.limit || 20;
      const staff = await this.resolveStaff(tx, organizationId, user);
      const loanWhere: Prisma.LoanWhereInput = {
        organizationId,
        status: { in: ['active', 'defaulted'] },
      };

      const where: Prisma.LoanScheduleWhereInput = {
        loan: loanWhere,
        dueAmount: { gt: tx.loanSchedule.fields.paidAmount },
        status: { in: ['pending', 'partially_paid', 'overdue'] },
        dueDate: { lt: businessDate() },
      };

      if (staff.role === 'branch_manager')
        loanWhere.customer = { branchId: staff.branchId };
      else if (query.branchId)
        loanWhere.customer = { branchId: query.branchId };
      if (staff.role === 'agent') loanWhere.assignedAgentId = staff.id;
      else if (query.agentId) loanWhere.assignedAgentId = query.agentId;
      if (query.minDaysOverdue !== undefined) {
        if (
          !Number.isInteger(query.minDaysOverdue) ||
          query.minDaysOverdue < 1 ||
          query.minDaysOverdue > 36500
        ) {
          throw new BadRequestException('Invalid minDaysOverdue value');
        }
        const d = businessDate();
        d.setUTCDate(d.getUTCDate() - query.minDaysOverdue);
        where.dueDate = { lte: d };
      }

      const total = await tx.loanSchedule.count({ where });
      const data = await tx.loanSchedule.findMany({
        where,
        orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
        include: {
          loan: {
            include: {
              customer: { select: { id: true, fullName: true, phone: true } },
            },
          },
        },
        skip: (page - 1) * limit,
        take: limit,
      });

      return {
        data,
        meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
      };
    });
  }

  async getPortfolioAtRisk(organizationId: string, user: AuthenticatedUser) {
    return this.tenantPrisma.run(
      organizationId,
      async (tx) => {
        const staff = await this.resolveStaff(tx, organizationId, user);
        return this.computePortfolioAtRisk(tx, organizationId, staff);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async computePortfolioAtRisk(
    tx: Prisma.TransactionClient,
    organizationId: string,
    staff: StaffUser,
  ) {
    const today = businessDate();
    const balances = await tx.loan.findMany({
      where: {
        organizationId,
        status: { in: ['active', 'defaulted'] },
        ...(staff.role === 'agent' ? { assignedAgentId: staff.id } : {}),
        ...(staff.role === 'branch_manager'
          ? { customer: { branchId: staff.branchId } }
          : {}),
      },
      select: { outstandingBalance: true },
    });
    this.sumMoney(balances.map((loan) => loan.outstandingBalance));
    const result = await tx.$queryRaw<
      {
        par_1: Prisma.Decimal | null;
        par_30: Prisma.Decimal | null;
        par_90: Prisma.Decimal | null;
      }[]
    >`
        select
          sum(case when overdue_days > 1 then l.outstanding_balance else 0 end) / nullif(sum(l.outstanding_balance), 0) as par_1,
          sum(case when overdue_days > 30 then l.outstanding_balance else 0 end) / nullif(sum(l.outstanding_balance), 0) as par_30,
          sum(case when overdue_days > 90 then l.outstanding_balance else 0 end) / nullif(sum(l.outstanding_balance), 0) as par_90
        from "loans" l
        ${staff.role === 'branch_manager' && staff.branchId ? Prisma.sql`join "customers" c on c.id = l.customer_id and c.organization_id = l.organization_id` : Prisma.empty}
        join lateral (
          select coalesce(max(${today}::date - s.due_date), 0) as overdue_days
          from "loan_schedule" s
          where s.loan_id = l.id and s.status in ('pending', 'partially_paid', 'overdue') and s.due_amount > s.paid_amount
        ) x on true
        where l.status in ('active', 'defaulted') and l.organization_id = ${organizationId}::uuid
        ${staff.role === 'branch_manager' && staff.branchId ? Prisma.sql`and c.branch_id = ${staff.branchId}::uuid` : Prisma.empty}
        ${staff.role === 'agent' ? Prisma.sql`and l.assigned_agent_id = ${staff.id}::uuid` : Prisma.empty}
      `;

    return {
      par_1: this.riskFraction(result[0]?.par_1),
      par_30: this.riskFraction(result[0]?.par_30),
      par_90: this.riskFraction(result[0]?.par_90),
    };
  }

  async getCollectionEfficiency(
    organizationId: string,
    query: CollectionEfficiencyQueryDto,
    caller: AuthenticatedUser,
  ) {
    return this.tenantPrisma.run(organizationId, async (tx) => {
      const user = await this.resolveStaff(tx, organizationId, caller);
      return this.computeCollectionEfficiency(tx, organizationId, query, user);
    });
  }

  private async computeCollectionEfficiency(
    tx: Prisma.TransactionClient,
    organizationId: string,
    query: CollectionEfficiencyQueryDto,
    user: StaffUser,
  ) {
    this.requireManagementReport(user);
    if (query.groupBy && query.groupBy !== 'agent')
      throw new BadRequestException('Only agent grouping is supported');
    const today = businessDate();
    const parseDate = (value: string | undefined) => {
      if (!value) return undefined;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        throw new BadRequestException('Report dates must use YYYY-MM-DD');
      const date = new Date(`${value}T00:00:00.000Z`);
      if (
        !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value
      )
        throw new BadRequestException('Invalid report date');
      return date;
    };
    const dateFrom = parseDate(query.dateFrom);
    const requestedDateTo = parseDate(query.dateTo);
    const dateTo =
      requestedDateTo && requestedDateTo < today ? requestedDateTo : today;
    if (dateFrom && dateFrom > dateTo)
      throw new BadRequestException('Report date range is unavailable');
    const result = await tx.$queryRaw<Record<string, unknown>[]>`
        SELECT
          s.id as staff_id,
          s.full_name as agent_name,
          COALESCE(sched.total_due, 0)::float as total_due,
          COALESCE(sched.total_collected, 0)::float as total_collected,
          CASE
            WHEN COALESCE(sched.total_due, 0) = 0 THEN 0
            ELSE ROUND((COALESCE(sched.total_collected, 0) / COALESCE(sched.total_due, 0)) * 100, 2)::float
          END as efficiency_percent
        FROM "staff" s
        LEFT JOIN (
          SELECT l.assigned_agent_id, SUM(ls.due_amount) as total_due, SUM(ls.paid_amount) as total_collected
          FROM "customers" c
          JOIN "loans" l ON l.customer_id = c.id AND l.organization_id = c.organization_id AND l.status IN ('active', 'defaulted', 'closed')
          JOIN "loan_schedule" ls ON ls.loan_id = l.id AND ls.due_date <= ${dateTo}::date AND ls.status <> 'waived'
          WHERE c.organization_id = ${organizationId}::uuid
            ${user.role === 'branch_manager' && user.branchId ? Prisma.sql`AND c.branch_id = ${user.branchId}::uuid` : Prisma.empty}
            ${dateFrom ? Prisma.sql`AND ls.due_date >= ${dateFrom}::date` : Prisma.empty}
          GROUP BY l.assigned_agent_id
        ) sched ON sched.assigned_agent_id = s.id
        WHERE s.organization_id = ${organizationId}::uuid
          AND s.role = 'agent'
          AND s.is_active = true
          ${user.role === 'branch_manager' && user.branchId ? Prisma.sql`AND EXISTS (SELECT 1 FROM "loans" l JOIN "customers" c ON c.id = l.customer_id AND c.organization_id = l.organization_id WHERE l.assigned_agent_id = s.id AND l.organization_id = ${organizationId}::uuid AND c.branch_id = ${user.branchId}::uuid)` : Prisma.empty}
        ORDER BY efficiency_percent DESC
      `;
    return { data: result };
  }

  async getAgentPerformance(organizationId: string, caller: AuthenticatedUser) {
    return this.tenantPrisma.run(organizationId, async (tx) => {
      const user = await this.resolveStaff(tx, organizationId, caller);
      return this.computeAgentPerformance(tx, organizationId, user);
    });
  }

  private async computeAgentPerformance(
    tx: Prisma.TransactionClient,
    organizationId: string,
    user: StaffUser,
  ) {
    this.requireManagementReport(user);
    const today = businessDate();
    const result = await tx.$queryRaw<Record<string, unknown>[]>`
        SELECT
          s.id as staff_id,
          s.full_name as agent_name,
          COALESCE(coll.collections_made, 0)::int as collections_made,
          COALESCE(coll.total_collected, 0)::float as total_collected,
          COALESCE(cust.customers_assigned, 0)::int as customers_assigned
        FROM "staff" s
        LEFT JOIN (
          SELECT assigned_agent_id, COUNT(id) as customers_assigned
          FROM "customers"
          WHERE organization_id = ${organizationId}::uuid
            ${user.role === 'branch_manager' && user.branchId ? Prisma.sql`AND branch_id = ${user.branchId}::uuid` : Prisma.empty}
          GROUP BY assigned_agent_id
        ) cust ON cust.assigned_agent_id = s.id
        LEFT JOIN (
          SELECT col.collected_by, COUNT(col.id) as collections_made, SUM(col.amount) as total_collected
          FROM "collections" col
          JOIN "customers" c ON c.id = col.customer_id AND c.organization_id = col.organization_id
          WHERE col.organization_id = ${organizationId}::uuid
            AND col.status IN ('recorded', 'verified')
            AND col.collection_date <= ${today}::date
            ${user.role === 'branch_manager' && user.branchId ? Prisma.sql`AND c.branch_id = ${user.branchId}::uuid` : Prisma.empty}
          GROUP BY collected_by
        ) coll ON coll.collected_by = s.id
        WHERE s.organization_id = ${organizationId}::uuid
          AND s.role = 'agent'
          AND s.is_active = true
          ${user.role === 'branch_manager' && user.branchId ? Prisma.sql`AND (EXISTS (SELECT 1 FROM "customers" c WHERE c.assigned_agent_id = s.id AND c.organization_id = ${organizationId}::uuid AND c.branch_id = ${user.branchId}::uuid) OR EXISTS (SELECT 1 FROM "collections" col JOIN "customers" c ON c.id = col.customer_id AND c.organization_id = col.organization_id WHERE col.collected_by = s.id AND col.organization_id = ${organizationId}::uuid AND c.branch_id = ${user.branchId}::uuid AND col.status IN ('recorded', 'verified') AND col.collection_date <= ${today}::date))` : Prisma.empty}
        ORDER BY total_collected DESC
      `;
    return { data: result };
  }

  async exportData(
    organizationId: string,
    type: string,
    user: AuthenticatedUser,
  ): Promise<string> {
    return this.tenantPrisma.run(
      organizationId,
      async (tx) => {
        if (user.type !== 'staff' || user.organizationId !== organizationId)
          throw new ForbiddenException();
        const actor = await this.resolveStaff(tx, organizationId, user);
        if (actor.role !== 'org_admin') throw new ForbiddenException();
        if (type === 'par') {
          const result = await this.computePortfolioAtRisk(
            tx,
            organizationId,
            actor,
          );
          return this.csv(
            ['overdueDays', 'portfolioAtRiskPercent'],
            [
              [1, result.par_1 * 100],
              [30, result.par_30 * 100],
              [90, result.par_90 * 100],
            ],
          );
        }
        if (type === 'efficiency' || type === 'agents') {
          const { data } =
            type === 'efficiency'
              ? await this.computeCollectionEfficiency(
                  tx,
                  organizationId,
                  {},
                  actor,
                )
              : await this.computeAgentPerformance(tx, organizationId, actor);
          const fields =
            type === 'efficiency'
              ? [
                  'staff_id',
                  'agent_name',
                  'total_due',
                  'total_collected',
                  'efficiency_percent',
                ]
              : [
                  'staff_id',
                  'agent_name',
                  'collections_made',
                  'total_collected',
                  'customers_assigned',
                ];
          return this.csv(
            fields,
            data.map((row) => fields.map((field) => row[field])),
          );
        }
        return this.exportRecords(tx, organizationId, type);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private csv(headers: string[], rows: unknown[][]): string {
    return `${headers.join(',')}\n${rows
      .map((row) =>
        row
          .map((value) => {
            if (value === null || value === undefined)
              return this.sanitizeCsvField('');
            if (
              typeof value !== 'string' &&
              typeof value !== 'number' &&
              typeof value !== 'boolean' &&
              typeof value !== 'bigint'
            )
              throw new BadRequestException('Invalid report export field');
            return this.sanitizeCsvField(String(value));
          })
          .join(','),
      )
      .join('\n')}`;
  }

  private async exportRecords(
    tx: Prisma.TransactionClient,
    organizationId: string,
    type: string,
  ): Promise<string> {
    if (type === 'customers') {
      const data = await tx.customer.findMany({
        where: { organizationId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          customerCode: true,
          fullName: true,
          phone: true,
          email: true,
          address: true,
          branchId: true,
          assignedAgentId: true,
          kycStatus: true,
          isActive: true,
        },
      });
      return this.csv(
        [
          'id',
          'customerCode',
          'fullName',
          'phone',
          'email',
          'address',
          'branchId',
          'assignedAgentId',
          'kycStatus',
          'isActive',
        ],
        data.map((row) => [
          row.id,
          row.customerCode,
          row.fullName,
          row.phone,
          row.email,
          row.address,
          row.branchId,
          row.assignedAgentId,
          row.kycStatus,
          row.isActive,
        ]),
      );
    }
    if (type === 'loans') {
      const data = await tx.loan.findMany({
        where: { organizationId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          loanCode: true,
          customerId: true,
          loanProductId: true,
          principalAmount: true,
          interestType: true,
          interestRateAnnual: true,
          collectionFrequency: true,
          tenure: true,
          totalPayable: true,
          totalCollected: true,
          outstandingBalance: true,
          status: true,
          startDate: true,
          expectedEndDate: true,
          assignedAgentId: true,
        },
      });
      return this.csv(
        [
          'id',
          'loanCode',
          'customerId',
          'loanProductId',
          'principalAmount',
          'interestType',
          'interestRateAnnual',
          'collectionFrequency',
          'tenure',
          'totalPayable',
          'totalCollected',
          'outstandingBalance',
          'status',
          'startDate',
          'expectedEndDate',
          'assignedAgentId',
        ],
        data.map((row) => [
          row.id,
          row.loanCode,
          row.customerId,
          row.loanProductId,
          row.principalAmount.toString(),
          row.interestType,
          row.interestRateAnnual.toString(),
          row.collectionFrequency,
          row.tenure,
          row.totalPayable.toString(),
          row.totalCollected.toString(),
          row.outstandingBalance.toString(),
          row.status,
          row.startDate ? row.startDate.toISOString().slice(0, 10) : '',
          row.expectedEndDate
            ? row.expectedEndDate.toISOString().slice(0, 10)
            : '',
          row.assignedAgentId,
        ]),
      );
    }
    if (type === 'collections') {
      const data = await tx.collection.findMany({
        where: { organizationId },
        orderBy: [
          { collectionDate: 'asc' },
          { collectedAt: 'asc' },
          { id: 'asc' },
        ],
        select: {
          id: true,
          loanId: true,
          amount: true,
          collectionDate: true,
          status: true,
          receiptNumber: true,
        },
      });
      return this.csv(
        ['id', 'loanId', 'amount', 'collectionDate', 'status', 'receiptNumber'],
        data.map((row) => [
          row.id,
          row.loanId,
          row.amount.toString(),
          row.collectionDate.toISOString().slice(0, 10),
          row.status,
          row.receiptNumber,
        ]),
      );
    }
    if (type === 'schedule') {
      const data = await tx.loanSchedule.findMany({
        where: { loan: { organizationId } },
        orderBy: [
          { loanId: 'asc' },
          { installmentNumber: 'asc' },
          { id: 'asc' },
        ],
        select: {
          id: true,
          loanId: true,
          installmentNumber: true,
          dueDate: true,
          dueAmount: true,
          paidAmount: true,
          status: true,
        },
      });
      return this.csv(
        [
          'id',
          'loanId',
          'installmentNumber',
          'dueDate',
          'dueAmount',
          'paidAmount',
          'status',
        ],
        data.map((row) => [
          row.id,
          row.loanId,
          row.installmentNumber,
          row.dueDate.toISOString().slice(0, 10),
          row.dueAmount.toString(),
          row.paidAmount.toString(),
          row.status,
        ]),
      );
    }
    throw new BadRequestException('Unsupported report export type');
  }

  async getBranchComparison(organizationId: string, caller: AuthenticatedUser) {
    return this.tenantPrisma.run(organizationId, async (tx) => {
      const actor = await this.resolveStaff(tx, organizationId, caller);
      if (actor.role !== 'org_admin') throw new ForbiddenException();
      const today = businessDate();
      const firstDayOfMonth = new Date(
        today.toISOString().slice(0, 7) + '-01T00:00:00.000Z',
      );

      const result = await tx.$queryRaw<Record<string, unknown>[]>`
        SELECT
          b.id as branch_id,
          b.name as branch_name,
          COUNT(DISTINCT l.id) FILTER (WHERE l.status = 'active')::int as active_loans_count,
          COALESCE(SUM(l.outstanding_balance), 0)::float as total_outstanding_amount,
          COALESCE((
            SELECT SUM(col.amount)
            FROM "collections" col
            JOIN "customers" cust ON col.customer_id = cust.id AND cust.organization_id = col.organization_id
            WHERE col.organization_id = ${organizationId}::uuid
              AND cust.branch_id = b.id
              AND col.collection_date >= ${firstDayOfMonth}::date
              AND col.collection_date <= ${today}::date
              AND col.status IN ('recorded', 'verified')
          ), 0)::float as collections_this_month,
          (
            SELECT COUNT(DISTINCT ln.id)
            FROM "loan_schedule" s
            JOIN "loans" ln ON s.loan_id = ln.id
            JOIN "customers" cu ON ln.customer_id = cu.id AND cu.organization_id = ln.organization_id
            WHERE s.status IN ('pending', 'partially_paid', 'overdue')
              AND s.due_date < ${today}::date AND s.due_amount > s.paid_amount
              AND cu.branch_id = b.id
              AND ln.status IN ('active', 'defaulted') AND ln.outstanding_balance > 0
              AND ln.organization_id = ${organizationId}::uuid
          )::int as overdue_count,
          COUNT(DISTINCT c.id)::int as number_of_customers,
          (
            SELECT COUNT(DISTINCT st.id)
            FROM "staff" st
            WHERE st.branch_id = b.id AND st.organization_id = b.organization_id AND st.is_active = true AND st.role = 'agent'
          )::int as number_of_agents
        FROM "branches" b
        LEFT JOIN "customers" c ON c.branch_id = b.id AND c.organization_id = b.organization_id
        LEFT JOIN "loans" l ON l.customer_id = c.id AND l.organization_id = c.organization_id AND l.status IN ('active', 'defaulted')
        WHERE b.organization_id = ${organizationId}::uuid
          AND b.is_active = true
        GROUP BY b.id, b.name
        ORDER BY b.name ASC
      `;

      return { data: result };
    });
  }
}
