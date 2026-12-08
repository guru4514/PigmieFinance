import { describe, expect, it } from 'vitest';
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_ENTITY_TYPE_OPTIONS,
  buildAuditLogQueryParams,
  resolveAuditTotalPages,
} from './audit-log-filters';

describe('audit log filter contracts', () => {
  it('uses unique exact backend action and entityType values', () => {
    const actionValues = AUDIT_ACTION_OPTIONS.map((o) => o.value);
    const entityValues = AUDIT_ENTITY_TYPE_OPTIONS.map((o) => o.value);
    expect(new Set(actionValues).size).toBe(actionValues.length);
    expect(new Set(entityValues).size).toBe(entityValues.length);
    expect(actionValues).toContain('loan.create');
    expect(actionValues).toContain('collection.recorded');
    expect(entityValues).toContain('loan_product');
    expect(entityValues).toContain('approval');
  });

  it('builds sanitized query params and resolves totalPages cleanly', () => {
    expect(buildAuditLogQueryParams({ action: '', entityType: 'loan', page: 2 })).toEqual({
      page: 2,
      limit: 20,
      entityType: 'loan',
    });
    expect(resolveAuditTotalPages({ totalPages: 5 })).toBe(5);
    expect(resolveAuditTotalPages({ totalPages: 0 })).toBe(1);
    expect(resolveAuditTotalPages(undefined)).toBe(1);
  });
});
