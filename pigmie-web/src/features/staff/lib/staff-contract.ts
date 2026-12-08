import { z } from 'zod';
import type { StaffRole } from '../hooks/use-staff';

export const staffFormSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Name is required'),
    email: z.string().trim().email('Valid email is required'),
    role: z.enum(['org_admin', 'branch_manager', 'agent', 'accountant']),
    branchId: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role === 'branch_manager' && !data.branchId?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A branch is required for Branch Manager',
        path: ['branchId'],
      });
    }
  });

export type StaffFormValues = z.infer<typeof staffFormSchema>;

/** Validates whether a role + branch selection satisfies backend branch_manager constraints. */
export function canSaveStaffBranchRole(
  role: StaffRole,
  branchId?: string | null,
): boolean {
  if (role !== 'branch_manager') return true;
  return Boolean(branchId && branchId !== 'none' && branchId.trim().length > 0);
}

/** Build sanitized CreateStaffDto payload from form values. */
export function buildStaffCreatePayload(values: StaffFormValues) {
  return {
    fullName: values.fullName.trim(),
    email: values.email.trim(),
    role: values.role,
    branchId: values.branchId?.trim() || undefined,
  };
}
