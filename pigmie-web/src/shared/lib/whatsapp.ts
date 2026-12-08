/** Normalize phone digits for wa.me links with an idempotent 91 country code prefix. */
export function normalizeWhatsAppPhone(phone: string): string {
  const trimmed = phone.trim();
  if (!trimmed) return '';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (hasPlus) {
    return digits;
  }
  const withoutLeadingZero =
    digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  if (withoutLeadingZero.length === 12 && withoutLeadingZero.startsWith('91')) {
    return withoutLeadingZero;
  }
  if (withoutLeadingZero.length === 10) {
    return `91${withoutLeadingZero}`;
  }
  return withoutLeadingZero;
}

export function openWhatsApp(phone: string, message: string) {
  const normalized = normalizeWhatsAppPhone(phone);
  if (!normalized) return;
  const encoded = encodeURIComponent(message);
  window.open(
    `https://wa.me/${normalized}?text=${encoded}`,
    '_blank',
    'noopener,noreferrer',
  );
}

export interface DueScheduleSnapshotItem {
  dueDate: string;
  dueAmount?: number | string;
  paidAmount?: number | string;
  remaining?: number | string;
}

export interface DueLoanOverdueInput {
  overdueAmount: number;
  daysOverdue?: number;
  oldestOverdueDate?: string;
  dueItems?: DueScheduleSnapshotItem[];
}

function toIsoCalendarDate(value: string): string | null {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString().slice(0, 10) : null;
}

/** Find the earliest unpaid due date (YYYY-MM-DD) from dueItems or oldestOverdueDate. */
export function getEarliestUnpaidDueDate(
  loan: DueLoanOverdueInput,
): string | null {
  if (loan.oldestOverdueDate) {
    const iso = toIsoCalendarDate(loan.oldestOverdueDate);
    if (iso) return iso;
  }
  if (!Array.isArray(loan.dueItems) || loan.dueItems.length === 0) {
    return null;
  }
  let earliest: string | null = null;
  for (const item of loan.dueItems) {
    const remaining =
      item.remaining !== undefined
        ? Number(item.remaining)
        : Number(item.dueAmount ?? 0) - Number(item.paidAmount ?? 0);
    if (!Number.isFinite(remaining) || remaining <= 0) continue;
    const iso = toIsoCalendarDate(String(item.dueDate ?? ''));
    if (!iso) continue;
    if (!earliest || iso < earliest) {
      earliest = iso;
    }
  }
  return earliest;
}

/** Compute real overdue days from loan/due date relative to referenceDate (YYYY-MM-DD). */
export function computeLoanDaysOverdue(
  loan: DueLoanOverdueInput,
  referenceDate: string,
): number {
  if (typeof loan.daysOverdue === 'number' && Number.isFinite(loan.daysOverdue)) {
    return Math.max(0, Math.floor(loan.daysOverdue));
  }
  const earliest = getEarliestUnpaidDueDate(loan);
  const refIso = toIsoCalendarDate(referenceDate);
  if (earliest && refIso) {
    const refMs = Date.parse(`${refIso}T00:00:00.000Z`);
    const dueMs = Date.parse(`${earliest}T00:00:00.000Z`);
    if (Number.isFinite(refMs) && Number.isFinite(dueMs)) {
      const diffDays = Math.floor((refMs - dueMs) / 86_400_000);
      if (diffDays > 0) return diffDays;
      if (loan.overdueAmount <= 0) return 0;
    }
  }
  return loan.overdueAmount > 0 ? 1 : 0;
}

export function generateReceiptMessage(data: {
  customerName: string;
  amount: number;
  date: string;
  loanId: string;
  outstandingBalance?: number;
  organizationName?: string;
}) {
  return (
    `🧾 *Payment Receipt*\n\n` +
    `Customer: ${data.customerName}\n` +
    `Amount: ₹${(data.amount || 0).toLocaleString('en-IN')}\n` +
    `Date: ${data.date}\n` +
    `Loan ID: ${data.loanId}\n` +
    (data.outstandingBalance === undefined
      ? '\n'
      : `Outstanding: ₹${data.outstandingBalance.toLocaleString('en-IN')}\n\n`) +
    `${data.organizationName ? `— ${data.organizationName}` : ''}`
  );
}

export function generateReminderMessage(data: {
  customerName: string;
  dueAmount: number;
  dueDate: string;
  daysOverdue: number;
  organizationName?: string;
}) {
  const dueLine =
    data.daysOverdue > 0
      ? `Your payment of ₹${(data.dueAmount || 0).toLocaleString('en-IN')} was due on ${data.dueDate} (${data.daysOverdue} ${data.daysOverdue === 1 ? 'day' : 'days'} overdue).\n\n`
      : `Your payment of ₹${(data.dueAmount || 0).toLocaleString('en-IN')} is due on ${data.dueDate}.\n\n`;

  return (
    `🔔 *Payment Reminder*\n\n` +
    `Dear ${data.customerName},\n\n` +
    dueLine +
    `Please make the payment at your earliest convenience.\n\n` +
    `${data.organizationName ? `— ${data.organizationName}` : ''}`
  );
}
