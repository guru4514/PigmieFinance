import { describe, expect, it, vi } from 'vitest';
import {
  computeLoanDaysOverdue,
  generateReminderMessage,
  getEarliestUnpaidDueDate,
  normalizeWhatsAppPhone,
  openWhatsApp,
} from './whatsapp';

describe('WhatsApp helpers and overdue day calculations', () => {
  it('normalizes Indian and international phone numbers idempotently', () => {
    expect(normalizeWhatsAppPhone('9876543210')).toBe('919876543210');
    expect(normalizeWhatsAppPhone('919876543210')).toBe('919876543210');
    expect(normalizeWhatsAppPhone('+91 98765-43210')).toBe('919876543210');
    expect(normalizeWhatsAppPhone('09876543210')).toBe('919876543210');
    expect(normalizeWhatsAppPhone('+44 7911 123456')).toBe('447911123456');
    expect(
      normalizeWhatsAppPhone(normalizeWhatsAppPhone('9876543210')),
    ).toBe('919876543210');
  });

  it('opens wa.me links with noopener,noreferrer window features', () => {
    const open = vi.fn();
    vi.stubGlobal('window', { open });

    openWhatsApp('+91 98765 43210', 'Hello!');
    expect(open).toHaveBeenCalledWith(
      'https://wa.me/919876543210?text=Hello!',
      '_blank',
      'noopener,noreferrer',
    );
    vi.unstubAllGlobals();
  });

  it('computes real daysOverdue from earliest unpaid schedule dueDate', () => {
    const loan = {
      overdueAmount: 500,
      dueItems: [
        { dueDate: '2026-10-14T00:00:00.000Z', remaining: 0 },
        { dueDate: '2026-10-10T00:00:00.000Z', remaining: 250 },
        { dueDate: '2026-10-15T00:00:00.000Z', remaining: 250 },
      ],
    };
    expect(getEarliestUnpaidDueDate(loan)).toBe('2026-10-10');
    expect(computeLoanDaysOverdue(loan, '2026-10-15')).toBe(5);
    expect(computeLoanDaysOverdue({ overdueAmount: 0 }, '2026-10-15')).toBe(0);
    expect(computeLoanDaysOverdue({ overdueAmount: 200 }, '2026-10-15')).toBe(1);
  });

  it('formats reminder messages cleanly for both today-due and overdue loans', () => {
    expect(
      generateReminderMessage({
        customerName: 'Asha',
        dueAmount: 500,
        dueDate: '15 Oct 2026',
        daysOverdue: 0,
      }),
    ).toContain('is due on 15 Oct 2026.');

    expect(
      generateReminderMessage({
        customerName: 'Asha',
        dueAmount: 500,
        dueDate: '10 Oct 2026',
        daysOverdue: 5,
      }),
    ).toContain('was due on 10 Oct 2026 (5 days overdue).');
  });
});
