import { GUARDS_METADATA } from '@nestjs/common/constants';
import { StaffController } from './staff.controller';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { ALLOW_FIRST_FACTOR_KEY } from '../../common/decorators/allow-first-factor.decorator';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

jest.mock('../../common/utils/jwks-verifier.util', () => ({
  verifySupabaseToken: jest.fn(),
}));

describe('Account setup admission policy', () => {
  it.each(['accountSetup', 'requestAccountSetup'] as const)(
    'preserves MFA and administrator guards for %s',
    (method) => {
      expect(Reflect.getMetadata(GUARDS_METADATA, StaffController)).toEqual([
        SupabaseAuthGuard,
        RolesGuard,
      ]);
      const handler = Object.getOwnPropertyDescriptor(
        StaffController.prototype,
        method,
      )!.value as object;
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['org_admin']);
      expect(
        Reflect.getMetadata(ALLOW_FIRST_FACTOR_KEY, handler),
      ).toBeUndefined();
      expect(
        Reflect.getMetadata(ALLOW_FIRST_FACTOR_KEY, StaffController),
      ).toBeUndefined();
    },
  );
});
