import { describe, expect, it } from 'vitest';
import {
  extractLoanApiErrorMessage,
  extractScheduleRows,
  getRestructurableInstallments,
  getScheduleStatusMeta,
  normalizeScheduleRowAmounts,
} from './loan-schedule-contract';

describe('loan schedule and restructure contracts', () => {
  it('reads dueAmount, principalComponent, and interestComponent from numeric or decimal-string backend rows', () => {
    expect(
      normalizeScheduleRowAmounts({
        dueAmount: '550.00',
        principalComponent: '500.00',
        interestComponent: '50.00',
        paidAmount: '100.25',
      }),
    ).toEqual({
      dueAmount: 550,
      principalComponent: 500,
      interestComponent: 50,
      paidAmount: 100.25,
    });

    expect(
      normalizeScheduleRowAmounts({
        dueAmount: 1200,
        principalComponent: 1000,
        interestComponent: 200,
      }),
    ).toEqual({
      dueAmount: 1200,
      principalComponent: 1000,
      interestComponent: 200,
      paidAmount: 0,
    });
  });

  it('unwraps both direct array responses and wrapped { data } responses cleanly', () => {
    const row = { id: 's-1', installmentNumber: 1, dueDate: '2026-12-01', status: 'pending' };
    expect(extractScheduleRows([row])).toEqual([row]);
    expect(extractScheduleRows({ data: [row] })).toEqual([row]);
    expect(extractScheduleRows(undefined)).toEqual([]);
    expect(extractScheduleRows(null)).toEqual([]);
  });

  it('filters only unpaid pending or overdue installments for restructuring, excluding paid, partially_paid, and waived', () => {
    const schedule = [
      { id: '1', installmentNumber: 1, dueDate: '2026-11-01', status: 'paid', paidAmount: '500.00' },
      { id: '2', installmentNumber: 2, dueDate: '2026-11-02', status: 'partially_paid', paidAmount: '200.00' },
      { id: '4', installmentNumber: 4, dueDate: '2026-11-04', status: 'pending', paidAmount: '0.00' },
      { id: '3', installmentNumber: 3, dueDate: '2026-11-03', status: 'overdue', paidAmount: 0 },
      { id: '5', installmentNumber: 5, dueDate: '2026-11-05', status: 'waived', paidAmount: '0.00' },
      { id: '6', installmentNumber: 6, dueDate: '2026-11-06', status: 'pending', paidAmount: '10.00' },
    ];

    expect(getRestructurableInstallments(schedule).map((row) => row.id)).toEqual(['3', '4']);
  });

  it('provides accessible status styles for partially_paid and waived alongside standard statuses', () => {
    expect(getScheduleStatusMeta('partially_paid').label).toBe('PARTIALLY PAID');
    expect(getScheduleStatusMeta('partially_paid').badgeClassName).toContain('text-amber-700');
    expect(getScheduleStatusMeta('waived').label).toBe('WAIVED');
    expect(getScheduleStatusMeta('waived').badgeClassName).toContain('text-slate-700');
    expect(getScheduleStatusMeta('paid').badgeClassName).toContain('text-emerald-700');
    expect(getScheduleStatusMeta('overdue').badgeClassName).toContain('text-rose-700');
  });

  it('extracts readable API error messages from NestJS HttpExceptionFilter payloads', () => {
    expect(
      extractLoanApiErrorMessage(
        {
          response: {
            data: {
              error: {
                code: 'VALIDATION_ERROR',
                message: 'Cannot restructure from an already paid or partially paid installment',
              },
            },
          },
        },
        'Fallback',
      ),
    ).toBe('Cannot restructure from an already paid or partially paid installment');

    expect(
      extractLoanApiErrorMessage(
        { response: { data: { error: { message: ['newTenure must be >= 1'] } } } },
        'Fallback',
      ),
    ).toBe('newTenure must be >= 1');

    expect(extractLoanApiErrorMessage(null, 'Fallback')).toBe('Fallback');
  });
});
