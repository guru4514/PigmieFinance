import { describe, expect, it } from 'vitest';
import { formatAuditAction, formatAuditEntityType } from './format-audit';

describe('audit log formatters', () => {
  it('formats known dot and snake_case audit actions cleanly', () => {
    expect(formatAuditAction('loan.create')).toBe('Loan Created');
    expect(formatAuditAction('loan_product.create')).toBe('Loan Product Created');
    expect(formatAuditAction('branch.create')).toBe('Branch Created');
    expect(formatAuditAction('custom.event_name')).toBe('Custom Event Name');
  });

  it('formats entity types cleanly with safe fallback', () => {
    expect(formatAuditEntityType('loan_product')).toBe('Loan Product');
    expect(formatAuditEntityType('organization')).toBe('Organization');
    expect(formatAuditEntityType(undefined)).toBe('Record');
  });
});
