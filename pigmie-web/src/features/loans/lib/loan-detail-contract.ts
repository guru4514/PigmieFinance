import Decimal from 'decimal.js';

export interface LoanScheduleRow {
  id?: string;
  installmentNumber?: number;
  dueDate: string;
  dueAmount: number | string;
  paidAmount?: number | string | null;
  status?: string | null;
}

export interface NextLoanInstallment {
  id?: string;
  installmentNumber?: number;
  dueDate: string;
  dueAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: string;
}

export interface LoanCollectionRecord {
  id: string;
  amount: number | string;
  collectionDate?: string | null;
  collectedAt?: string | null;
  collectionMethod?: string | null;
  receiptNumber?: string | null;
  status?: string | null;
}

function parseScheduleTimestamp(dueDate: string): number | null {
  const parsed = Date.parse(dueDate);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Pick the earliest unpaid, non-waived installment from a loan repayment schedule.
 * Returns null if no unpaid installment exists or the loan status is terminal/pre-disbursal.
 */
export function getNextLoanInstallment(
  schedule: ReadonlyArray<LoanScheduleRow> | null | undefined,
  options?: { loanStatus?: string | null },
): NextLoanInstallment | null {
  if (
    options?.loanStatus &&
    !['active', 'defaulted'].includes(options.loanStatus)
  ) {
    return null;
  }
  if (!Array.isArray(schedule) || schedule.length === 0) {
    return null;
  }

  const candidates: Array<{
    row: LoanScheduleRow;
    due: Decimal;
    paid: Decimal;
    remaining: Decimal;
  }> = [];

  for (const row of schedule) {
    if (row.status === 'paid' || row.status === 'waived') {
      continue;
    }
    const due = new Decimal(row.dueAmount ?? 0);
    const paid = new Decimal(row.paidAmount ?? 0);
    if (!due.isFinite() || !paid.isFinite()) {
      continue;
    }
    const remaining = due.minus(paid);
    if (remaining.lte(0)) {
      continue;
    }
    candidates.push({ row, due, paid, remaining });
  }

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => {
    const aNum = a.row.installmentNumber;
    const bNum = b.row.installmentNumber;
    if (
      typeof aNum === 'number' &&
      typeof bNum === 'number' &&
      Number.isFinite(aNum) &&
      Number.isFinite(bNum) &&
      aNum !== bNum
    ) {
      return aNum - bNum;
    }
    const aTime = parseScheduleTimestamp(a.row.dueDate);
    const bTime = parseScheduleTimestamp(b.row.dueDate);
    if (aTime !== null && bTime !== null && aTime !== bTime) {
      return aTime - bTime;
    }
    return String(a.row.dueDate).localeCompare(String(b.row.dueDate));
  });

  const earliest = candidates[0];
  return {
    id: earliest.row.id,
    installmentNumber: earliest.row.installmentNumber,
    dueDate: earliest.row.dueDate,
    dueAmount: earliest.due.toDecimalPlaces(2).toNumber(),
    paidAmount: earliest.paid.toDecimalPlaces(2).toNumber(),
    remainingAmount: earliest.remaining.toDecimalPlaces(2).toNumber(),
    status: earliest.row.status || 'pending',
  };
}

function parseCollectionTimestamp(record: LoanCollectionRecord): number | null {
  const raw = record.collectedAt || record.collectionDate;
  if (!raw) return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Pick the most recent non-reversed collection with a positive amount suitable for sharing.
 * Returns null if no non-reversed positive collection exists, preventing fabricated zero receipts.
 */
export function getShareableLoanCollection<T extends LoanCollectionRecord>(
  collections: ReadonlyArray<T> | null | undefined,
): T | null {
  if (!Array.isArray(collections) || collections.length === 0) {
    return null;
  }

  const eligible = collections
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      if (item.status === 'reversed') {
        return false;
      }
      const amount = Number(item.amount);
      return Number.isFinite(amount) && amount > 0;
    });

  if (eligible.length === 0) {
    return null;
  }

  eligible.sort((a, b) => {
    const aTime = parseCollectionTimestamp(a.item);
    const bTime = parseCollectionTimestamp(b.item);
    if (aTime !== null && bTime !== null && aTime !== bTime) {
      return bTime - aTime;
    }
    return a.index - b.index;
  });

  return eligible[0].item;
}
