import { staffInvitationDeliveryEnabled } from './staff-invitation-policy';
describe('Controlled staging email', () => {
  const environment = {
    APP_ENV: 'staging',
    STAFF_INVITATIONS_ENABLED: 'true',
    STAGING_EMAIL_PROVIDER_VERIFIED: 'true',
    STAGING_STAFF_INVITATION_RECIPIENTS: 'approved@example.test',
  };
  it('defaults to disabled', () => {
    expect(staffInvitationDeliveryEnabled('approved@example.test', {})).toBe(
      false,
    );
  });
  it('allows only the exact approved mailbox after both gates', () => {
    expect(
      staffInvitationDeliveryEnabled('APPROVED@example.test', environment),
    ).toBe(true);
    expect(
      staffInvitationDeliveryEnabled('other@example.test', environment),
    ).toBe(false);
    expect(
      staffInvitationDeliveryEnabled('approved@example.test.evil', environment),
    ).toBe(false);
  });
  it.each([
    'STAFF_INVITATIONS_ENABLED',
    'STAGING_EMAIL_PROVIDER_VERIFIED',
    'STAGING_STAFF_INVITATION_RECIPIENTS',
  ])('blocks missing %s', (key) => {
    expect(
      staffInvitationDeliveryEnabled('approved@example.test', {
        ...environment,
        [key]: undefined,
      }),
    ).toBe(false);
  });
  it.each([
    '*',
    'approved@example.test,',
    'bad mailbox',
    Array(6).fill('approved@example.test').join(','),
  ])('blocks malformed or broad recipient configuration', (recipients) => {
    expect(
      staffInvitationDeliveryEnabled('approved@example.test', {
        ...environment,
        STAGING_STAFF_INVITATION_RECIPIENTS: recipients,
      }),
    ).toBe(false);
  });
});
