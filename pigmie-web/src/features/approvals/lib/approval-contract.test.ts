import { describe, expect, it } from 'vitest';
import {
  isSelfSubmittedApproval,
  summarizeApprovalPayload,
} from './approval-contract';

describe('approval contract helpers', () => {
  it('detects self-submitted requests via submittedById, requestedById, or submittedBy.id', () => {
    expect(
      isSelfSubmittedApproval({ submittedById: 'staff-1' }, 'staff-1'),
    ).toBe(true);
    expect(
      isSelfSubmittedApproval({ requestedById: 'staff-1' }, 'staff-1'),
    ).toBe(true);
    expect(
      isSelfSubmittedApproval({ submittedBy: { id: 'staff-1', fullName: 'A' } }, 'staff-1'),
    ).toBe(true);
    expect(
      isSelfSubmittedApproval({ submittedById: 'staff-2' }, 'staff-1'),
    ).toBe(false);
    expect(
      isSelfSubmittedApproval({ submittedById: 'staff-1' }, undefined),
    ).toBe(false);
  });

  it('summarizes restructure and pre-closure approval payloads cleanly', () => {
    expect(
      summarizeApprovalPayload({
        actionType: 'restructure_loan',
        payload: {
          fromInstallmentNumber: 4,
          newTenure: 12,
          reason: 'Seasonal income adjustment',
        },
      }),
    ).toEqual([
      { label: 'From Installment', value: '#4' },
      { label: 'New Tenure', value: '12 installments' },
      { label: 'Reason', value: 'Seasonal income adjustment' },
    ]);

    expect(
      summarizeApprovalPayload({
        actionType: 'close_loan',
        payload: { preClosureAmount: 15250.5 },
      }),
    ).toEqual([{ label: 'Pre-Closure Amount', value: '₹15,250.50' }]);

    expect(
      summarizeApprovalPayload({
        actionType: 'delete_customer',
        payload: {},
      }),
    ).toEqual([]);
  });
});
