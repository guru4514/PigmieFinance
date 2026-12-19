import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildSmsTemplates,
  extractSmsErrorMessage,
  hasUnsubstitutedSmsPlaceholders,
  isValidSmsPhone,
  sanitizeSmsPhone,
} from './sms-helpers';

describe('SMS dialog phone sanitization and template helpers', () => {
  it('sanitizes formatted phone numbers to E.164/digits accepted by SendSmsDto', () => {
    expect(sanitizeSmsPhone(' +91 98765-43210 ')).toBe('+919876543210');
    expect(sanitizeSmsPhone('(098) 765-4321')).toBe('0987654321');
    expect(sanitizeSmsPhone('98765 43210')).toBe('9876543210');
    expect(sanitizeSmsPhone('   ')).toBe('');

    expect(isValidSmsPhone(sanitizeSmsPhone('+91 98765-43210'))).toBe(true);
    expect(isValidSmsPhone(sanitizeSmsPhone('123'))).toBe(false);
    expect(isValidSmsPhone('')).toBe(false);
  });

  it('uses explicit editable placeholders instead of dummy hardcoded amounts', () => {
    const templates = buildSmsTemplates('Asha Devi', '08/12/2026');
    expect(templates.collectionReminder).not.toContain('₹1000');
    expect(templates.collectionReceipt).not.toContain('RCPT-123');
    expect(templates.loanApproved).not.toContain('₹50000');
    expect(templates.paymentOverdue).not.toContain('5 days');

    expect(hasUnsubstitutedSmsPlaceholders(templates.collectionReminder)).toBe(true);
    expect(hasUnsubstitutedSmsPlaceholders(templates.collectionReceipt)).toBe(true);
    expect(hasUnsubstitutedSmsPlaceholders('Dear Asha Devi, paid ₹500.')).toBe(false);
  });

  it('extracts API error messages cleanly and avoids raw browser alerts in SmsDialog', () => {
    expect(
      extractSmsErrorMessage({
        response: { data: { error: { message: 'SMS recipients are outside your permitted scope' } } },
      }),
    ).toBe('SMS recipients are outside your permitted scope');
    expect(extractSmsErrorMessage(new Error('network'))).toBe(
      'Failed to send SMS. Please check settings and try again.',
    );

    const smsDialogSource = readFileSync(
      new URL('../customers/components/sms-dialog.tsx', import.meta.url),
      'utf8',
    );
    expect(smsDialogSource).not.toMatch(/\balert\s*\(/);
    expect(smsDialogSource).toContain('result?.success === true');

    const detailPageSource = readFileSync(
      new URL('../customers/pages/customer-detail-page.tsx', import.meta.url),
      'utf8',
    );
    expect(detailPageSource).toMatch(
      /<RoleGate\s+allowedRoles=\{\['org_admin',\s*'branch_manager'\]\}>\s*<SmsDialog/,
    );
  });
});
