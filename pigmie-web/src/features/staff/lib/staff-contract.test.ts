import { describe, expect, it } from 'vitest';
import {
  buildStaffCreatePayload,
  canSaveStaffBranchRole,
  staffFormSchema,
} from './staff-contract';

describe('staff form and role-branch contract', () => {
  it('requires branchId when creating or updating a branch_manager', () => {
    const missingBranch = staffFormSchema.safeParse({
      fullName: 'Manager One',
      email: 'mgr@example.com',
      role: 'branch_manager',
    });
    expect(missingBranch.success).toBe(false);
    if (!missingBranch.success) {
      expect(missingBranch.error.issues[0]?.path).toEqual(['branchId']);
    }

    expect(
      staffFormSchema.safeParse({
        fullName: 'Manager One',
        email: 'mgr@example.com',
        role: 'branch_manager',
        branchId: '00000000-0000-4000-8000-000000000010',
      }).success,
    ).toBe(true);

    expect(canSaveStaffBranchRole('branch_manager', 'none')).toBe(false);
    expect(canSaveStaffBranchRole('branch_manager', '')).toBe(false);
    expect(canSaveStaffBranchRole('branch_manager', 'branch-1')).toBe(true);
    expect(canSaveStaffBranchRole('agent', 'none')).toBe(true);
  });

  it('builds trimmed staff creation payloads omitting empty branchId', () => {
    expect(
      buildStaffCreatePayload({
        fullName: '  Asha Devi ',
        email: ' asha@example.com ',
        role: 'agent',
        branchId: '',
      }),
    ).toEqual({
      fullName: 'Asha Devi',
      email: 'asha@example.com',
      role: 'agent',
      branchId: undefined,
    });
  });
});
