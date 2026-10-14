export function staffInvitationDeliveryEnabled(
  email: string,
  environment = process.env,
): boolean {
  if (environment.STAFF_INVITATIONS_ENABLED !== 'true') return false;
  if (environment.APP_ENV !== 'staging') return true;
  if (environment.STAGING_EMAIL_PROVIDER_VERIFIED !== 'true') return false;
  const recipients = (environment.STAGING_STAFF_INVITATION_RECIPIENTS ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase());
  if (
    recipients.length > 5 ||
    recipients.some((value) => !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(value))
  )
    return false;
  return recipients.includes(email.trim().toLowerCase());
}
