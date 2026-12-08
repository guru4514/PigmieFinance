export type SmsTemplateKey =
  | 'custom'
  | 'collectionReminder'
  | 'collectionReceipt'
  | 'loanApproved'
  | 'paymentOverdue';

export function sanitizeSmsPhone(phone: string): string {
  const trimmed = phone.trim();
  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  return hasLeadingPlus ? `+${digits}` : digits;
}

export function isValidSmsPhone(phone: string): boolean {
  return /^\+?[0-9]{7,15}$/.test(phone);
}

export function buildSmsTemplates(
  customerName: string,
  dateLabel = new Date().toLocaleDateString(),
): Record<SmsTemplateKey, string> {
  const safeName = customerName.trim() || 'Customer';
  return {
    custom: '',
    collectionReminder: `Dear ${safeName}, your upcoming collection amount of ₹[Amount] is due on ${dateLabel}. Please ensure funds are available. - PigmieFinance`,
    collectionReceipt: `Dear ${safeName}, we have received your payment of ₹[Amount]. Receipt No: [Receipt No]. Thank you for choosing PigmieFinance.`,
    loanApproved: `Dear ${safeName}, your loan of ₹[Amount] has been approved. The amount will be disbursed shortly. - PigmieFinance`,
    paymentOverdue: `Dear ${safeName}, your payment of ₹[Amount] is overdue by [Days] days. Please pay immediately to avoid penalties. - PigmieFinance`,
  };
}

export function hasUnsubstitutedSmsPlaceholders(message: string): boolean {
  return /\[(Amount|Receipt No|Days)\]/i.test(message);
}

export function extractSmsErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const response = (error as { response?: { data?: { error?: { message?: unknown }; message?: unknown } } }).response;
    const nested = response?.data?.error?.message;
    if (typeof nested === 'string' && nested.trim()) return nested;
    const direct = response?.data?.message;
    if (typeof direct === 'string' && direct.trim()) return direct;
    if (Array.isArray(direct) && typeof direct[0] === 'string' && direct[0].trim()) return direct[0];
  }
  return 'Failed to send SMS. Please check settings and try again.';
}
