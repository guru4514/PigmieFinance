import { describe, expect, it } from 'vitest';
import {
  buildPortalDashboardSummary,
  buildPortalLoanSummary,
  portalCollectionsSchema,
  portalLoanSchema,
  portalLoansSchema,
  portalMeSchema,
  portalScheduleSchema,
} from './portal-contracts';

describe('portal contracts and summaries', () => {
  it('parses actual /portal/me and /portal/loans responses with Prisma decimal strings', () => {
    const me = portalMeSchema.parse({
      fullName: 'Asha Devi',
      phone: '9876543210',
      activeLoans: 1,
    });
    expect(me).toEqual({
      fullName: 'Asha Devi',
      phone: '9876543210',
      activeLoans: 1,
    });

    const loans = portalLoansSchema.parse([
      {
        id: '00000000-0000-4000-8000-000000000101',
        loanCode: 'LN-101',
        principalAmount: '10000.50',
        interestRateAnnual: '12.000',
        totalPayable: '11200.50',
        totalCollected: '3000.25',
        outstandingBalance: '8200.25',
        status: 'active',
        loanProduct: { id: 'prod-1', name: 'Daily Microloan' },
      },
      {
        id: '00000000-0000-4000-8000-000000000102',
        loanCode: 'LN-102',
        principalAmount: '5000.25',
        interestRateAnnual: '10.000',
        totalPayable: '5500.25',
        totalCollected: '5500.25',
        outstandingBalance: '0.00',
        status: 'closed',
        loanProduct: { id: 'prod-2', name: 'Weekly Loan' },
      },
      {
        id: '00000000-0000-4000-8000-000000000103',
        loanCode: 'LN-103',
        principalAmount: '2500.00',
        interestRateAnnual: '14.000',
        totalPayable: '2800.00',
        totalCollected: '1000.00',
        outstandingBalance: '1800.00',
        status: 'defaulted',
        loanProduct: null,
      },
      {
        id: '00000000-0000-4000-8000-000000000104',
        loanCode: 'LN-104',
        principalAmount: '4000.00',
        interestRateAnnual: '12.000',
        totalPayable: '4400.00',
        totalCollected: '0.00',
        outstandingBalance: '4400.00',
        status: 'pending_approval',
        loanProduct: { name: 'Pending Loan' },
      },
    ]);

    expect(loans[0].principalAmount).toBe(10000.5);
    expect(loans[0].outstandingBalance).toBe(8200.25);

    const dashboardSummary = buildPortalDashboardSummary(loans);
    expect(dashboardSummary).toEqual({
      totalActiveLoans: 1,
      totalDisbursed: 17500.75,
      totalOutstanding: 10000.25,
    });
  });

  it('rejects malformed HTML or legacy fabricated portal envelopes', () => {
    expect(() => portalMeSchema.parse('<html></html>')).toThrow();
    expect(() =>
      portalMeSchema.parse({ customer: { fullName: 'Asha' }, loans: [], stats: {} }),
    ).toThrow();
    expect(() => portalLoansSchema.parse({ data: [] })).toThrow();
    expect(() => portalLoanSchema.parse({ id: 'loan-1', amount: 1000 })).toThrow();
    expect(() => portalScheduleSchema.parse('<html>')).toThrow();
    expect(() => portalCollectionsSchema.parse(null)).toThrow();
  });

  it('computes loan summary from schedule and non-reversed collections', () => {
    const loan = portalLoanSchema.parse({
      id: '00000000-0000-4000-8000-000000000201',
      loanCode: 'LN-201',
      principalAmount: '1000.00',
      interestRateAnnual: '12.000',
      totalPayable: '1200.00',
      totalCollected: '350.00',
      outstandingBalance: '850.00',
      status: 'active',
      loanProduct: { name: 'Daily Micro' },
    });

    const schedule = portalScheduleSchema.parse([
      {
        id: 'sch-3',
        installmentNumber: 3,
        dueDate: '2026-12-03T00:00:00.000Z',
        dueAmount: '400.00',
        paidAmount: '0.00',
        status: 'pending',
      },
      {
        id: 'sch-1',
        installmentNumber: 1,
        dueDate: '2026-12-01T00:00:00.000Z',
        dueAmount: '400.00',
        paidAmount: '0.00',
        status: 'waived',
      },
      {
        id: 'sch-2',
        installmentNumber: 2,
        dueDate: '2026-12-02T00:00:00.000Z',
        dueAmount: '400.00',
        paidAmount: '150.00',
        status: 'overdue',
      },
    ]);

    const collections = portalCollectionsSchema.parse([
      {
        id: 'col-1',
        amount: '200.00',
        collectionDate: '2026-12-01',
        collectionMethod: 'cash',
        receiptNumber: 'RCP-001',
        status: 'verified',
      },
      {
        id: 'col-2',
        amount: '500.00',
        collectionDate: '2026-12-01',
        collectionMethod: 'cash',
        receiptNumber: 'RCP-002',
        status: 'reversed',
      },
      {
        id: 'col-3',
        amount: '150.00',
        collectionDate: '2026-12-02',
        collectionMethod: 'cheque',
        receiptNumber: null,
        status: 'recorded',
      },
    ]);

    const summary = buildPortalLoanSummary(loan, schedule, collections);
    expect(summary).toEqual({
      totalPayable: 1200,
      totalPaid: 350,
      progressPercent: 29,
      nextInstallment: {
        id: 'sch-2',
        installmentNumber: 2,
        dueDate: '2026-12-02T00:00:00.000Z',
        dueAmount: 400,
        paidAmount: 150,
        remainingAmount: 250,
        status: 'overdue',
      },
    });
  });

  it('returns null nextInstallment when all installments are paid or waived or loan is closed', () => {
    const activeLoan = portalLoanSchema.parse({
      id: '00000000-0000-4000-8000-000000000202',
      loanCode: 'LN-202',
      principalAmount: '1000',
      interestRateAnnual: '12',
      totalPayable: '1000',
      outstandingBalance: '0',
      status: 'active',
    });

    const settledSchedule = portalScheduleSchema.parse([
      {
        id: 'sch-1',
        installmentNumber: 1,
        dueDate: '2026-12-01',
        dueAmount: '500',
        paidAmount: '500',
        status: 'paid',
      },
      {
        id: 'sch-2',
        installmentNumber: 2,
        dueDate: '2026-12-02',
        dueAmount: '500',
        paidAmount: '0',
        status: 'waived',
      },
    ]);

    expect(buildPortalLoanSummary(activeLoan, settledSchedule, []).nextInstallment).toBeNull();

    const closedLoan = { ...activeLoan, status: 'closed' as const };
    const unpaidSchedule = portalScheduleSchema.parse([
      {
        id: 'sch-3',
        installmentNumber: 1,
        dueDate: '2026-12-01',
        dueAmount: '500',
        paidAmount: '0',
        status: 'pending',
      },
    ]);
    expect(buildPortalLoanSummary(closedLoan, unpaidSchedule, []).nextInstallment).toBeNull();
  });
});
