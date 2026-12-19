import Decimal from 'decimal.js';
import { z } from 'zod';

const decimalValueSchema = z
  .union([z.number(), z.string()])
  .transform((value, ctx) => {
    const raw = typeof value === 'number' ? String(value) : value.trim();
    if (!raw) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Expected numeric decimal value',
      });
      return z.NEVER;
    }
    try {
      const parsed = new Decimal(raw);
      if (!parsed.isFinite()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Decimal value must be finite',
        });
        return z.NEVER;
      }
      return parsed.toNumber();
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid decimal value',
      });
      return z.NEVER;
    }
  });

export const portalMeSchema = z.object({
  fullName: z.string(),
  phone: z.string(),
  activeLoans: z.number().int().nonnegative(),
});
export type PortalMe = z.infer<typeof portalMeSchema>;

export const loanStatusSchema = z.enum([
  'pending_approval',
  'approved',
  'rejected',
  'active',
  'closed',
  'defaulted',
  'written_off',
]);
export type PortalLoanStatus = z.infer<typeof loanStatusSchema>;

export const portalLoanSchema = z.object({
  id: z.string().min(1),
  loanCode: z.string().min(1),
  principalAmount: decimalValueSchema,
  interestType: z.enum(['flat', 'reducing_balance']).optional(),
  interestRateAnnual: decimalValueSchema,
  collectionFrequency: z
    .enum(['daily', 'weekly', 'biweekly', 'monthly'])
    .optional(),
  tenure: z.number().int().nonnegative().optional(),
  installmentAmount: decimalValueSchema.optional(),
  totalPayable: decimalValueSchema,
  totalCollected: decimalValueSchema.optional(),
  outstandingBalance: decimalValueSchema,
  status: loanStatusSchema,
  startDate: z.string().nullable().optional(),
  expectedEndDate: z.string().nullable().optional(),
  loanProduct: z
    .object({
      id: z.string().min(1).optional(),
      name: z.string(),
    })
    .nullable()
    .optional(),
});
export type PortalLoan = z.infer<typeof portalLoanSchema>;
export const portalLoansSchema = z.array(portalLoanSchema);

export const portalScheduleRowSchema = z.object({
  id: z.string().min(1),
  loanId: z.string().min(1).optional(),
  installmentNumber: z.number().int().positive(),
  dueDate: z.string().min(1),
  principalComponent: decimalValueSchema.optional(),
  interestComponent: decimalValueSchema.optional(),
  dueAmount: decimalValueSchema,
  paidAmount: decimalValueSchema,
  status: z.enum(['pending', 'partially_paid', 'paid', 'overdue', 'waived']),
});
export type PortalScheduleItem = z.infer<typeof portalScheduleRowSchema>;
export const portalScheduleSchema = z.array(portalScheduleRowSchema);

export const portalCollectionSchema = z.object({
  id: z.string().min(1),
  amount: decimalValueSchema,
  collectionDate: z.string().min(1),
  collectedAt: z.string().min(1).optional(),
  collectionMethod: z.enum(['cash', 'cheque', 'other']),
  receiptNumber: z.string().nullable().optional(),
  status: z.enum(['recorded', 'verified', 'disputed', 'reversed']),
});
export type PortalCollection = z.infer<typeof portalCollectionSchema>;
export const portalCollectionsSchema = z.array(portalCollectionSchema);

export interface PortalDashboardSummary {
  totalActiveLoans: number;
  totalDisbursed: number;
  totalOutstanding: number;
}

export interface PortalNextInstallment {
  id: string;
  installmentNumber: number;
  dueDate: string;
  dueAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: PortalScheduleItem['status'];
}

export interface PortalLoanSummary {
  totalPayable: number;
  totalPaid: number;
  progressPercent: number;
  nextInstallment: PortalNextInstallment | null;
}

const DISBURSED_LOAN_STATUSES = new Set<PortalLoanStatus>([
  'active',
  'defaulted',
  'closed',
]);
const OUTSTANDING_LOAN_STATUSES = new Set<PortalLoanStatus>([
  'active',
  'defaulted',
]);
const SETTLED_LOAN_STATUSES = new Set<PortalLoanStatus>([
  'closed',
  'written_off',
  'rejected',
]);

/**
 * Computes customer dashboard totals from server loans using Decimal arithmetic.
 */
export function buildPortalDashboardSummary(
  loans: readonly PortalLoan[],
): PortalDashboardSummary {
  let totalActiveLoans = 0;
  let totalDisbursed = new Decimal(0);
  let totalOutstanding = new Decimal(0);

  for (const loan of loans) {
    if (loan.status === 'active') {
      totalActiveLoans += 1;
    }
    if (DISBURSED_LOAN_STATUSES.has(loan.status)) {
      totalDisbursed = totalDisbursed.plus(loan.principalAmount);
    }
    if (OUTSTANDING_LOAN_STATUSES.has(loan.status)) {
      totalOutstanding = totalOutstanding.plus(loan.outstandingBalance);
    }
  }

  return {
    totalActiveLoans,
    totalDisbursed: totalDisbursed.toDecimalPlaces(2).toNumber(),
    totalOutstanding: totalOutstanding.toDecimalPlaces(2).toNumber(),
  };
}

/**
 * Derives repayment totals (excluding reversed collections) and the earliest
 * unpaid, non-waived installment due.
 */
export function buildPortalLoanSummary(
  loan: PortalLoan,
  schedule: readonly PortalScheduleItem[],
  collections: readonly PortalCollection[],
): PortalLoanSummary {
  const totalPayableDecimal = new Decimal(loan.totalPayable).toDecimalPlaces(2);
  let totalPaidDecimal = new Decimal(0);

  for (const collection of collections) {
    if (collection.status !== 'reversed') {
      totalPaidDecimal = totalPaidDecimal.plus(collection.amount);
    }
  }
  totalPaidDecimal = totalPaidDecimal.toDecimalPlaces(2);

  const progressPercent = totalPayableDecimal.gt(0)
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            totalPaidDecimal.div(totalPayableDecimal).mul(100).toNumber(),
          ),
        ),
      )
    : 0;

  let nextInstallment: PortalNextInstallment | null = null;
  if (!SETTLED_LOAN_STATUSES.has(loan.status)) {
    const sortedSchedule = [...schedule].sort(
      (a, b) => a.installmentNumber - b.installmentNumber,
    );
    for (const item of sortedSchedule) {
      if (item.status === 'paid' || item.status === 'waived') {
        continue;
      }
      const remaining = new Decimal(item.dueAmount)
        .minus(item.paidAmount)
        .toDecimalPlaces(2);
      if (remaining.gt(0)) {
        nextInstallment = {
          id: item.id,
          installmentNumber: item.installmentNumber,
          dueDate: item.dueDate,
          dueAmount: item.dueAmount,
          paidAmount: item.paidAmount,
          remainingAmount: remaining.toNumber(),
          status: item.status,
        };
        break;
      }
    }
  }

  return {
    totalPayable: totalPayableDecimal.toNumber(),
    totalPaid: totalPaidDecimal.toNumber(),
    progressPercent,
    nextInstallment,
  };
}

export function formatPortalCurrency(amount: number): string {
  if (!Number.isFinite(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatPortalDate(value: string): string {
  const date = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00+05:30` : value,
  );
  if (!Number.isFinite(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}
