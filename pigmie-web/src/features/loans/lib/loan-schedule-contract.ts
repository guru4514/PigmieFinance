export type LoanScheduleStatus =
  | 'pending'
  | 'paid'
  | 'overdue'
  | 'partially_paid'
  | 'waived'
  | string;

export interface ScheduleInstallmentRow {
  id: string;
  installmentNumber?: number;
  dueDate: string;
  dueAmount?: number | string | null;
  principalComponent?: number | string | null;
  interestComponent?: number | string | null;
  paidAmount?: number | string | null;
  status: LoanScheduleStatus;
  // Legacy aliases retained as fallback only
  expectedAmount?: number | string | null;
  principalAmount?: number | string | null;
  interestAmount?: number | string | null;
}

export interface NormalizedScheduleAmounts {
  dueAmount: number;
  principalComponent: number;
  interestComponent: number;
  paidAmount: number;
}

function toFiniteAmount(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') {
    return 0;
  }
  const num = typeof value === 'string' ? Number(value.trim()) : value;
  return Number.isFinite(num) ? num : 0;
}

/**
 * Normalizes backend Prisma/LoansService schedule amounts (`dueAmount`,
 * `principalComponent`, `interestComponent`, `paidAmount`), handling decimal
 * strings as well as numeric values.
 */
export function normalizeScheduleRowAmounts(
  row: Pick<
    ScheduleInstallmentRow,
    | 'dueAmount'
    | 'principalComponent'
    | 'interestComponent'
    | 'paidAmount'
    | 'expectedAmount'
    | 'principalAmount'
    | 'interestAmount'
  >,
): NormalizedScheduleAmounts {
  return {
    dueAmount: toFiniteAmount(row.dueAmount ?? row.expectedAmount),
    principalComponent: toFiniteAmount(row.principalComponent ?? row.principalAmount),
    interestComponent: toFiniteAmount(row.interestComponent ?? row.interestAmount),
    paidAmount: toFiniteAmount(row.paidAmount),
  };
}

/**
 * Unwraps `/loans/:id/schedule` responses whether returned directly as an
 * array (actual backend contract) or wrapped in `{ data: [...] }`.
 */
export function extractScheduleRows<T = ScheduleInstallmentRow>(
  scheduleResponse: T[] | { data?: T[] | null } | null | undefined,
): T[] {
  if (Array.isArray(scheduleResponse)) {
    return scheduleResponse;
  }
  if (
    scheduleResponse &&
    typeof scheduleResponse === 'object' &&
    Array.isArray(scheduleResponse.data)
  ) {
    return scheduleResponse.data;
  }
  return [];
}

/**
 * Filters schedule rows eligible as the starting installment for loan
 * restructuring, matching `LoansService.restructure` (`pending` or `overdue`
 * with zero paid amount).
 */
export function getRestructurableInstallments<
  T extends Pick<ScheduleInstallmentRow, 'status' | 'installmentNumber' | 'paidAmount'>,
>(schedule: ReadonlyArray<T> | null | undefined): T[] {
  if (!Array.isArray(schedule)) {
    return [];
  }
  return schedule
    .filter((row) => {
      const status = String(row.status || '').toLowerCase();
      if (status !== 'pending' && status !== 'overdue') {
        return false;
      }
      return toFiniteAmount(row.paidAmount) <= 0;
    })
    .slice()
    .sort((a, b) => (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0));
}

export function getScheduleStatusMeta(status: LoanScheduleStatus): {
  label: string;
  badgeClassName: string;
} {
  const normalized = String(status || 'pending').toLowerCase();
  switch (normalized) {
    case 'paid':
      return {
        label: 'PAID',
        badgeClassName:
          'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
      };
    case 'overdue':
      return {
        label: 'OVERDUE',
        badgeClassName:
          'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30',
      };
    case 'partially_paid':
      return {
        label: 'PARTIALLY PAID',
        badgeClassName:
          'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
      };
    case 'waived':
      return {
        label: 'WAIVED',
        badgeClassName:
          'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
      };
    default:
      return {
        label: normalized.replace(/_/g, ' ').toUpperCase(),
        badgeClassName:
          'bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 border-yellow-500/30',
      };
  }
}

export function extractLoanApiErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const data = (
      error as {
        response?: {
          data?: { error?: { message?: unknown }; message?: unknown };
        };
      }
    ).response?.data;
    const msg = data?.error?.message ?? data?.message;
    if (typeof msg === 'string' && msg.trim()) return msg;
    if (Array.isArray(msg)) {
      const parts = msg.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
      if (parts.length > 0) return parts.join(', ');
    }
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}
