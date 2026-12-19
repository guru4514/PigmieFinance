import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LoanScheduleTable } from './loan-schedule-table';

describe('LoanScheduleTable rendering', () => {
  it('renders non-zero backend schedule fields and status badges', () => {
    const html = renderToStaticMarkup(
      <LoanScheduleTable
        payments={[
          {
            id: 'sched-1',
            installmentNumber: 1,
            dueDate: '2026-12-20T00:00:00.000Z',
            dueAmount: '110.00',
            principalComponent: '100.00',
            interestComponent: '10.00',
            status: 'partially_paid',
          },
          {
            id: 'sched-2',
            installmentNumber: 2,
            dueDate: '2026-12-27T00:00:00.000Z',
            dueAmount: 55,
            principalComponent: 50,
            interestComponent: 5,
            status: 'waived',
          },
        ]}
      />,
    );
    expect(html).toContain('₹110');
    expect(html).toContain('₹100');
    expect(html).toContain('₹10');
    expect(html).toContain('PARTIALLY PAID');
    expect(html).toContain('WAIVED');
    expect(html).not.toContain('No payment schedule available');
  });

  it('renders empty state when there are no schedule rows', () => {
    const html = renderToStaticMarkup(<LoanScheduleTable payments={[]} />);
    expect(html).toContain('No payment schedule available');
  });
});
