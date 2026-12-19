import {
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
} from '@nestjs/common';
import { StaffService } from './staff.service';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';

const getUserById = jest.fn();
const updateUserById = jest.fn();
const inviteUserByEmail = jest.fn();
const resetPasswordForEmail = jest.fn();
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      admin: { getUserById, updateUserById, inviteUserByEmail },
      resetPasswordForEmail,
    },
  }),
}));

function harness() {
  const identity = {
    id: 'auth',
    email: 'synthetic@example.test',
    email_confirmed_at: null as string | null,
    app_metadata: {
      pigmie_organization_id: 'org',
      pigmie_provisioning_attempt: 'attempt',
    } as Record<string, unknown>,
  };
  getUserById.mockReset().mockImplementation(() =>
    Promise.resolve({
      data: { user: structuredClone(identity) },
      error: null,
    }),
  );
  updateUserById
    .mockReset()
    .mockImplementation(
      (_id, value: { app_metadata: Record<string, unknown> }) => {
        identity.app_metadata = structuredClone(value.app_metadata);
        return { data: { user: { id: 'auth' } }, error: null };
      },
    );
  inviteUserByEmail
    .mockReset()
    .mockResolvedValue({ data: { user: { id: 'auth' } }, error: null });
  resetPasswordForEmail.mockReset().mockResolvedValue({ error: null });
  const tx = {
    $executeRaw: jest.fn(),
    auditLog: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'review' }),
    },
    staff: {
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: 'admin', role: 'org_admin' }),
      findUnique: jest.fn().mockResolvedValue({
        id: 'staff',
        authUserId: 'auth',
        email: identity.email,
        isActive: true,
      }),
    },
  };
  const tenant = {
    run: (_org: string, action: (tx: unknown) => Promise<unknown>) =>
      action(tx),
  };
  return {
    service: new StaffService(tenant as unknown as TenantPrismaService),
    tx,
    identity,
  };
}

describe('Existing staff activation', () => {
  const original = { ...process.env };
  beforeEach(() => {
    delete process.env.STAGING_EMAIL_PROVIDER_VERIFIED;
    delete process.env.STAGING_STAFF_INVITATION_RECIPIENTS;
    process.env.SUPABASE_URL = 'https://example.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic';
    process.env.APP_ENV = 'test';
    process.env.STAFF_INVITATIONS_ENABLED = 'true';
    process.env.CORS_ORIGIN = 'https://app.example.test';
  });
  afterAll(() => {
    process.env = original;
  });
  it('checks status without sending or exposing identity metadata', async () => {
    const { service } = harness();
    const status = await service.accountSetup('org', 'staff', 'admin');
    expect(status).toMatchObject({
      status: 'not_sent',
      emailConfirmed: false,
      kind: 'invitation',
      canRequest: true,
    });
    expect(status).not.toHaveProperty('email');
    expect(updateUserById).not.toHaveBeenCalled();
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });
  it('permits explicit approved staging delivery for only the saved recipient', async () => {
    const { service, identity } = harness();
    process.env.APP_ENV = 'staging';
    process.env.STAGING_EMAIL_PROVIDER_VERIFIED = 'true';
    process.env.STAGING_STAFF_INVITATION_RECIPIENTS = identity.email;
    expect(
      await service.accountSetup('org', 'staff', 'admin', true),
    ).toMatchObject({ status: 'requested' });
    expect(inviteUserByEmail).toHaveBeenCalledTimes(1);
  });
  it.each(['staging', 'disabled'])(
    'suppresses %s delivery even for a direct request',
    async (environment) => {
      const { service } = harness();
      if (environment === 'staging') process.env.APP_ENV = 'staging';
      else delete process.env.STAFF_INVITATIONS_ENABLED;
      expect(
        await service.accountSetup('org', 'staff', 'admin', true),
      ).toMatchObject({
        status: 'not_sent',
        deliveryEnabled: false,
        canRequest: false,
      });
      expect(inviteUserByEmail).not.toHaveBeenCalled();
      expect(updateUserById).not.toHaveBeenCalled();
    },
  );
  it.each(['demoted', 'revoked'])(
    'rejects a %s actor before reading provider data',
    async () => {
      const { service, tx } = harness();
      tx.staff.findFirst.mockResolvedValue(null);
      await expect(
        service.accountSetup('org', 'staff', 'admin', true),
      ).rejects.toThrow(ForbiddenException);
      expect(getUserById).not.toHaveBeenCalled();
    },
  );
  it('rejects managers even when their branch permits directory access', async () => {
    const { service, tx } = harness();
    tx.staff.findFirst.mockResolvedValue({ role: 'branch_manager' });
    await expect(
      service.accountSetup('org', 'staff', 'admin', true),
    ).rejects.toThrow(ForbiddenException);
    expect(getUserById).not.toHaveBeenCalled();
  });
  it('hides foreign or missing targets under tenant predicate', async () => {
    const { service, tx } = harness();
    tx.staff.findUnique.mockResolvedValue(null);
    await expect(
      service.accountSetup('org', 'staff', 'admin', true),
    ).rejects.toThrow('Staff not found');
    expect(tx.staff.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'staff', organizationId: 'org' },
      }),
    );
    expect(getUserById).not.toHaveBeenCalled();
  });
  it('rejects inactive targets without modifying provider accounts', async () => {
    const { service, tx } = harness();
    tx.staff.findUnique.mockResolvedValue({ isActive: false });
    await expect(
      service.accountSetup('org', 'staff', 'admin', true),
    ).rejects.toThrow(ConflictException);
    expect(getUserById).not.toHaveBeenCalled();
  });
  it.each(['email', 'id', 'marker', 'banned'])(
    'rejects %s mismatch or restriction',
    async (kind) => {
      const { service, identity } = harness();
      if (kind === 'email') identity.email = 'other@example.test';
      if (kind === 'id') identity.id = 'other';
      if (kind === 'marker')
        identity.app_metadata.pigmie_organization_id = 'other';
      if (kind === 'banned')
        Object.assign(identity, { banned_until: '2999-01-01T00:00:00Z' });
      await expect(
        service.accountSetup('org', 'staff', 'admin', true),
      ).rejects.toThrow(ConflictException);
      expect(updateUserById).not.toHaveBeenCalled();
      expect(inviteUserByEmail).not.toHaveBeenCalled();
    },
  );
  it('persists unknown before sending then requested without changing identity or confirmation', async () => {
    const { service, identity } = harness();
    inviteUserByEmail.mockImplementation(() => {
      expect(identity.app_metadata.pigmie_delivery_journal).toEqual([
        expect.objectContaining({ status: 'unknown' }),
      ]);
      return { data: { user: { id: 'auth' } }, error: null };
    });
    expect(
      await service.accountSetup('org', 'staff', 'admin', true),
    ).toMatchObject({ status: 'requested', canRequest: false });
    expect(
      updateUserById.mock.calls.every(
        (call) =>
          Object.keys(
            (call as unknown[])[1] as Record<string, unknown>,
          ).join() === 'app_metadata',
      ),
    ).toBe(true);
    expect(identity.app_metadata.pigmie_delivery_journal).toEqual([
      expect.objectContaining({ status: 'requested' }),
    ]);
    await expect(
      service.accountSetup('org', 'staff', 'admin', true),
    ).rejects.toThrow('fifteen minutes');
    expect(inviteUserByEmail).toHaveBeenCalledTimes(1);
  });
  it('uses password recovery for a confirmed existing identity', async () => {
    const { service, identity } = harness();
    identity.email_confirmed_at = new Date().toISOString();
    expect(
      await service.accountSetup('org', 'staff', 'admin', true),
    ).toMatchObject({ kind: 'recovery', status: 'requested' });
    expect(resetPasswordForEmail).toHaveBeenCalledWith(identity.email, {
      redirectTo: 'https://app.example.test/update-password',
    });
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });
  it.each(['error', 'throw', 'different_identity'])(
    'retains unknown after interrupted or ambiguous %s delivery',
    async (failure) => {
      const { service, identity } = harness();
      if (failure === 'throw')
        inviteUserByEmail.mockRejectedValue(new Error('Synthetic timeout'));
      else
        inviteUserByEmail.mockResolvedValue({
          error: failure === 'error' ? {} : null,
          data: { user: { id: 'other' } },
        });
      expect(
        await service.accountSetup('org', 'staff', 'admin', true),
      ).toMatchObject({ status: 'unknown', canRequest: false });
      const restarted = new StaffService({
        run: (_org: string, action: (tx: unknown) => Promise<unknown>) =>
          action({
            $executeRaw: jest.fn(),
            auditLog: { findFirst: jest.fn().mockResolvedValue(null) },
            staff: {
              findFirst: jest.fn().mockResolvedValue({ role: 'org_admin' }),
              findUnique: jest.fn().mockResolvedValue({
                authUserId: 'auth',
                email: identity.email,
                isActive: true,
              }),
            },
          }),
      } as unknown as TenantPrismaService);
      await expect(
        restarted.accountSetup('org', 'staff', 'admin', true),
      ).rejects.toThrow('Operator review');
      expect(inviteUserByEmail).toHaveBeenCalledTimes(1);
    },
  );
  it('never sends when pre-send journal persistence fails', async () => {
    const { service } = harness();
    updateUserById.mockResolvedValue({ error: {}, data: {} });
    await expect(
      service.accountSetup('org', 'staff', 'admin', true),
    ).rejects.toThrow(InternalServerErrorException);
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });
  it('retains unknown when provider accepts but completion persistence fails', async () => {
    const { service, identity } = harness();
    updateUserById
      .mockImplementationOnce(
        (_id, data: { app_metadata: Record<string, unknown> }) => {
          identity.app_metadata = structuredClone(data.app_metadata);
          return { data: { user: { id: 'auth' } }, error: null };
        },
      )
      .mockResolvedValue({ data: {}, error: {} });
    expect(
      await service.accountSetup('org', 'staff', 'admin', true),
    ).toMatchObject({ status: 'unknown' });
    expect((await service.accountSetup('org', 'staff', 'admin')).status).toBe(
      'unknown',
    );
  });
  it('permits expired-link recovery after cooldown, retaining a bounded journal', async () => {
    const { service, identity } = harness();
    identity.app_metadata.pigmie_delivery_journal = Array.from(
      { length: 16 },
      (_, id) => ({
        id: String(id),
        at: '2020-01-01T00:00:00.000Z',
        kind: 'invitation',
        status: 'requested',
      }),
    );
    await service.accountSetup('org', 'staff', 'admin', true);
    expect(identity.app_metadata.pigmie_delivery_journal).toHaveLength(16);
    expect(inviteUserByEmail).toHaveBeenCalledTimes(1);
  });
  it.each([
    'http://public.example.test',
    'https://app.example.test/path',
    'https://app.example.test,https://other.example.test',
  ])(
    'rejects unsafe redirect %s in production before journal or send',
    async (origin) => {
      const { service } = harness();
      process.env.APP_ENV = 'production';
      process.env.CORS_ORIGIN = origin;
      await expect(
        service.accountSetup('org', 'staff', 'admin', true),
      ).rejects.toThrow('verified application origin');
      expect(updateUserById).not.toHaveBeenCalled();
    },
  );
  it('fails closed on malformed tracking state', async () => {
    const { service, identity } = harness();
    identity.app_metadata.pigmie_delivery_journal = [{ status: 'requested' }];
    await expect(
      service.accountSetup('org', 'staff', 'admin', true),
    ).rejects.toThrow('journal requires operator review');
    expect(inviteUserByEmail).not.toHaveBeenCalled();
  });
  function reviewHarness() {
    const h = harness();
    process.env.APP_ENV = 'staging';
    process.env.STAFF_INVITATIONS_ENABLED = 'false';
    h.identity.app_metadata.pigmie_delivery_journal = [
      {
        id: 'original',
        at: '2020-01-01T00:00:00.000Z',
        kind: 'invitation',
        status: 'unknown',
      },
    ];
    return h;
  }
  it('audits rejection without modifying the original journal, then permits one fresh attempt', async () => {
    const { service, tx, identity } = reviewHarness();
    const original = structuredClone(identity.app_metadata);
    expect(
      await service.reconcileRejectedInvitation(
        'org',
        'staff',
        'admin',
        'original',
        'provider_auth_rejection',
      ),
    ).toMatchObject({ status: 'failed', emailRequested: false });
    expect(identity.app_metadata).toEqual(original);
    expect(updateUserById).not.toHaveBeenCalled();
    expect(inviteUserByEmail).not.toHaveBeenCalled();
    const saved = (tx.auditLog.create.mock.calls[0] as unknown[])[0] as {
      data: unknown;
    };
    expect(saved.data).toMatchObject({
      action: 'staff.accountSetup.rejected',
      newValue: {
        attemptId: 'original',
        reason: 'smtp_authentication_rejected',
      },
    });
    tx.auditLog.findFirst.mockResolvedValue({ id: 'review' });
    process.env.STAFF_INVITATIONS_ENABLED = 'true';
    process.env.STAGING_EMAIL_PROVIDER_VERIFIED = 'true';
    process.env.STAGING_STAFF_INVITATION_RECIPIENTS = identity.email;
    expect(await service.accountSetup('org', 'staff', 'admin')).toMatchObject({
      status: 'failed',
      canRequest: true,
    });
    expect(
      await service.accountSetup('org', 'staff', 'admin', true),
    ).toMatchObject({ status: 'requested', canRequest: false });
    expect(identity.app_metadata.pigmie_delivery_journal).toEqual([
      ...(original.pigmie_delivery_journal as unknown[]),
      expect.objectContaining({ status: 'requested' }),
    ]);
    expect(inviteUserByEmail).toHaveBeenCalledTimes(1);
  });
  it.each([
    'enabled',
    'production',
    'demoted',
    'inactive',
    'foreign',
    'stale',
    'requested',
    'confirmed',
    'invited',
    'sent',
    'duplicate',
    'malformed',
    'evidence',
  ])(
    'blocks unsafe %s reconciliation without writes or sends',
    async (failure) => {
      const { service, tx, identity } = reviewHarness();
      if (failure === 'enabled') process.env.STAFF_INVITATIONS_ENABLED = 'true';
      if (failure === 'production') process.env.APP_ENV = 'production';
      if (failure === 'demoted') tx.staff.findFirst.mockResolvedValue(null);
      if (failure === 'inactive')
        tx.staff.findUnique.mockResolvedValue({ isActive: false });
      if (failure === 'foreign')
        identity.app_metadata.pigmie_organization_id = 'other';
      if (failure === 'requested')
        (
          identity.app_metadata.pigmie_delivery_journal as { status: string }[]
        )[0].status = 'requested';
      if (failure === 'confirmed')
        identity.email_confirmed_at = new Date().toISOString();
      if (failure === 'invited')
        Object.assign(identity, { invited_at: new Date().toISOString() });
      if (failure === 'sent')
        Object.assign(identity, {
          confirmation_sent_at: new Date().toISOString(),
        });
      if (failure === 'duplicate')
        tx.auditLog.findFirst.mockResolvedValue({ id: 'prior' });
      if (failure === 'malformed')
        identity.app_metadata.pigmie_delivery_journal = [{ status: 'unknown' }];
      await expect(
        service.reconcileRejectedInvitation(
          'org',
          'staff',
          'admin',
          failure === 'stale' ? 'other' : 'original',
          failure === 'evidence' ? 'raw secret url' : 'provider_auth_rejection',
        ),
      ).rejects.toThrow();
      expect(tx.auditLog.create).not.toHaveBeenCalled();
      expect(updateUserById).not.toHaveBeenCalled();
      expect(inviteUserByEmail).not.toHaveBeenCalled();
    },
  );
  it('audit failure leaves the unknown marker blocked', async () => {
    const { service, tx } = reviewHarness();
    tx.auditLog.create.mockRejectedValue(new Error('Synthetic audit failure'));
    await expect(
      service.reconcileRejectedInvitation(
        'org',
        'staff',
        'admin',
        'original',
        'provider_auth_rejection',
      ),
    ).rejects.toThrow('Synthetic audit failure');
    expect(await service.accountSetup('org', 'staff', 'admin')).toMatchObject({
      status: 'unknown',
      canRequest: false,
    });
  });
  it('review does not shorten the cooldown and a new ambiguous send blocks again', async () => {
    const { service, tx, identity } = reviewHarness();
    (identity.app_metadata.pigmie_delivery_journal as { at: string }[])[0].at =
      new Date().toISOString();
    tx.auditLog.findFirst.mockResolvedValue({ id: 'review' });
    process.env.STAFF_INVITATIONS_ENABLED = 'true';
    process.env.STAGING_EMAIL_PROVIDER_VERIFIED = 'true';
    process.env.STAGING_STAFF_INVITATION_RECIPIENTS = identity.email;
    await expect(
      service.accountSetup('org', 'staff', 'admin', true),
    ).rejects.toThrow('fifteen minutes');
    (identity.app_metadata.pigmie_delivery_journal as { at: string }[])[0].at =
      '2020-01-01T00:00:00.000Z';
    inviteUserByEmail.mockRejectedValue(
      new Error('Synthetic lost acknowledgement'),
    );
    expect(
      await service.accountSetup('org', 'staff', 'admin', true),
    ).toMatchObject({ status: 'unknown' });
    tx.auditLog.findFirst.mockResolvedValue(null);
    await expect(
      service.accountSetup('org', 'staff', 'admin', true),
    ).rejects.toThrow('Operator review');
    expect(inviteUserByEmail).toHaveBeenCalledTimes(1);
    const queries = tx.auditLog.findFirst.mock.calls;
    const lastQuery = (queries[queries.length - 1] as unknown[])[0] as {
      where: { newValue: { equals: string } };
    };
    expect(lastQuery.where.newValue.equals).not.toBe('original');
  });

  it('blocks localhost HTTP redirect when NODE_ENV=production unless APP_ENV=staging', async () => {
    const { service, identity } = harness();
    process.env.NODE_ENV = 'production';
    delete process.env.APP_ENV;
    process.env.CORS_ORIGIN = 'http://localhost:5173';
    await expect(
      service.accountSetup('org', 'staff', 'admin', true),
    ).rejects.toThrow('verified application origin');
    expect(inviteUserByEmail).not.toHaveBeenCalled();

    process.env.APP_ENV = 'staging';
    process.env.STAGING_EMAIL_PROVIDER_VERIFIED = 'true';
    process.env.STAGING_STAFF_INVITATION_RECIPIENTS = identity.email;
    await expect(
      service.accountSetup('org', 'staff', 'admin', true),
    ).resolves.toMatchObject({ status: 'requested' });
    expect(inviteUserByEmail).toHaveBeenCalledTimes(1);
  });
});
