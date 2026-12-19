import { describe, expect, it } from 'vitest';
import {
  getNextLoanInstallment,
  getShareableLoanCollection,
} from './loan-detail-contract';

describe('loan detail schedule and receipt share contracts', () => {
  it('picks the earliest unpaid non-waived schedule installment and computes remaining due amount', () => {
    const next = getNextLoanInstallment([
      {
        id: 's-1',
        installmentNumber: 1,
        dueDate: '2026-10-01',
        dueAmount: '500.00',
        paidAmount: '500.00',
        status: 'paid',
      },
      {
        id: 's-2',
        installmentNumber: 2,
        dueDate: '2026-10-02',
        dueAmount: '500.00',
        paidAmount: '0.00',
        status: 'waived',
      },
      {
        id: 's-4',
        installmentNumber: 4,
        dueDate: '2026-10-04',
        dueAmount: '500.00',
        paidAmount: '0.00',
        status: 'pending',
      },
      {
        id: 's-3',
        installmentNumber: 3,
        dueDate: '2026-10-03',
        dueAmount: '500.50',
        paidAmount: '200.25',
        status: 'partially_paid',
      },
    ]);

    expect(next).toEqual({
      id: 's-3',
      installmentNumber: 3,
      dueDate: '2026-10-03',
      dueAmount: 500.5,
      paidAmount: 200.25,
      remainingAmount: 300.25,
      status: 'partially_paid',
    });
  });

  it('returns null when all installments are paid or waived, or when loan is closed/written_off', () => {
    expect(
      getNextLoanInstallment([
        {
          id: 's-1',
          installmentNumber: 1,
          dueDate: '2026-10-01',
          dueAmount: 500,
          paidAmount: 500,
          status: 'paid',
        },
        {
          id: 's-2',
          installmentNumber: 2,
          dueDate: '2026-10-02',
          dueAmount: 500,
          paidAmount: 0,
          status: 'waived',
        },
      ]),
    ).toBeNull();

    expect(
      getNextLoanInstallment(
        [
          {
            id: 's-1',
            installmentNumber: 1,
            dueDate: '2026-10-01',
            dueAmount: 500,
            paidAmount: 0,
            status: 'pending',
          },
        ],
        { loanStatus: 'written_off' },
      ),
    ).toBeNull();

    expect(getNextLoanInstallment([])).toBeNull();
  });

  it('returns null for Share Receipt when no collections or only reversed/zero-amount collections exist', () => {
    expect(getShareableLoanCollection(undefined)).toBeNull();
    expect(getShareableLoanCollection([])).toBeNull();
    expect(
      getShareableLoanCollection([
        {
          id: 'col-rev',
          amount: '500.00',
          collectionDate: '2026-10-02',
          status: 'reversed',
        },
        {
          id: 'col-zero',
          amount: '0.00',
          collectionDate: '2026-10-03',
          status: 'recorded',
        },
      ]),
    ).toBeNull();
  });

  it('excludes reversed collections and picks the latest non-reversed collection for Share Receipt', () => {
    const shareable = getShareableLoanCollection([
      {
        id: 'col-latest-reversed',
        amount: '500.00',
        collectionDate: '2026-10-05',
        collectedAt: '2026-10-05T10:00:00.000Z',
        status: 'reversed',
      },
      {
        id: 'col-older-valid',
        amount: '250.00',
        collectionDate: '2026-10-03',
        collectedAt: '2026-10-03T10:00:00.000Z',
        status: 'recorded',
      },
      {
        id: 'col-newer-valid',
        amount: '500.00',
        collectionDate: '2026-10-04',
        collectedAt: '2026-10-04T10:00:00.000Z',
        status: 'verified',
      },
    ]);

    expect(shareable?.id).toBe('col-newer-valid');
    expect(Number(shareable?.amount)).toBe(500);
  });
});
