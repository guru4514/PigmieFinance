jest.mock('../../common/utils/jwks-verifier.util', () => ({
  verifySupabaseToken: jest.fn(),
}));
import { AUDIT_ACTION_KEY } from '../../common/decorators/audit-action.decorator';
import { LoansController } from './loans.controller';

describe('LoansController audit metadata', () => {
  it('does not attach a duplicate AuditAction decorator on restructure (audited atomically in LoansService)', () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      LoansController.prototype,
      'restructure',
    );
    expect(
      Reflect.getMetadata(AUDIT_ACTION_KEY, descriptor?.value as object),
    ).toBeUndefined();
  });

  it('keeps AuditAction metadata on regular close and other state transitions', () => {
    for (const [method, expected] of [
      ['create', 'loan.create'],
      ['approve', 'loan.approve'],
      ['reject', 'loan.reject'],
      ['disburse', 'loan.disburse'],
      ['close', 'loan.close'],
      ['writeOff', 'loan.write_off'],
      ['markDefault', 'loan.mark_default'],
    ] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(
        LoansController.prototype,
        method,
      );
      expect(
        Reflect.getMetadata(AUDIT_ACTION_KEY, descriptor?.value as object),
      ).toBe(expected);
    }
  });
});
