import { z } from 'zod';

export const GLOBAL_SIGN_OUT_SCOPE = 'global' as const;

export type GlobalSignOutClient = (options: {
  scope: typeof GLOBAL_SIGN_OUT_SCOPE;
}) => Promise<{
  error: { message?: string } | null;
}>;

export const organizationProfileSchema = z.object({
  name: z.string().trim().min(2, 'Organization name is required'),
  contactEmail: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || z.string().email().safeParse(value).success,
      { message: 'Invalid email address' },
    ),
  contactPhone: z.string().trim(),
});

export type OrganizationProfileFormValues = z.infer<
  typeof organizationProfileSchema
>;

export interface OrganizationUpdatePayload {
  name: string;
  contactEmail?: string;
  contactPhone?: string;
}

/**
 * Strips empty strings for optional organization contact fields to `undefined`
 * so `PATCH /organizations/me` does not fail `@IsOptional() @IsEmail()` with HTTP 400.
 */
export function buildOrganizationUpdatePayload(values: {
  name: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
}): OrganizationUpdatePayload {
  const name = values.name.trim();
  const contactEmail = values.contactEmail?.trim() || undefined;
  const contactPhone = values.contactPhone?.trim() || undefined;

  return {
    name,
    contactEmail,
    contactPhone,
  };
}

/**
 * Builds the password reset redirect URL targeting the dedicated
 * /update-password recovery route rather than /login.
 */
export function buildPasswordResetRedirect(origin: string): string {
  const normalized = origin.trim().replace(/\/+$/, '');
  if (!normalized) {
    throw new Error('Application origin is required for password reset redirect');
  }
  return `${normalized}/update-password`;
}

/**
 * Revokes all active sessions via Supabase global sign-out and surfaces any
 * error rather than clearing local UI state silently.
 */
export async function executeGlobalSignOut(
  signOut: GlobalSignOutClient,
): Promise<void> {
  const { error } = await signOut({ scope: GLOBAL_SIGN_OUT_SCOPE });
  if (error) {
    throw new Error(error.message || 'Failed to sign out of all sessions');
  }
}
