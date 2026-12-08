import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { TenantPrismaService } from '../../prisma/tenant-prisma.service';
import { CreateStaffDto } from './dto/create-staff.dto';
import { UpdateStaffDto } from './dto/update-staff.dto';
import { QueryStaffDto } from './dto/query-staff.dto';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { provisioningLockKey } from '../../common/utils/provisioning-lock.util';
import { staffInvitationDeliveryEnabled } from './staff-invitation-policy';

export const publicStaffSelect = {
  id: true,
  organizationId: true,
  authUserId: true,
  fullName: true,
  email: true,
  phone: true,
  role: true,
  branchId: true,
  employeeCode: true,
  isActive: true,
  twoFactorEnabled: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.StaffSelect;

@Injectable()
export class StaffService {
  private supabaseAdmin: ReturnType<typeof createClient>;

  constructor(private tenantPrisma: TenantPrismaService) {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !supabaseKey) {
      throw new Error(
        'Supabase admin credentials not configured in environment variables',
      );
    }
    this.supabaseAdmin = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) =>
          fetch(input, { ...init, signal: AbortSignal.timeout(10000) }),
      },
    });
  }

  async findAll(
    organizationId: string,
    query: QueryStaffDto,
    requestingUserId: string,
  ) {
    return this.tenantPrisma.run(organizationId, async (tx) => {
      const scope = await this.readScope(tx, organizationId, requestingUserId);
      const { page = 1, limit = 20, role, branchId, isActive } = query;
      const skip = (page - 1) * limit;

      const where: Prisma.StaffWhereInput = { ...scope };
      if (role) where.role = role;
      if (isActive !== undefined) where.isActive = isActive;

      if (scope.branchId === undefined && branchId) where.branchId = branchId;

      const total = await tx.staff.count({ where });
      const data = await tx.staff.findMany({
        select: publicStaffSelect,
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      });

      return {
        data,
        meta: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    });
  }

  async findOne(organizationId: string, id: string, requestingUserId: string) {
    return this.tenantPrisma.run(organizationId, async (tx) => {
      const scope = await this.readScope(tx, organizationId, requestingUserId);
      const staff = await tx.staff.findUnique({
        where: { id, ...scope },
        select: publicStaffSelect,
      });
      if (!staff) {
        throw new NotFoundException('Staff not found');
      }

      return staff;
    });
  }

  private async readScope(
    tx: Prisma.TransactionClient,
    organizationId: string,
    requestingUserId: string,
  ): Promise<{ organizationId: string; branchId?: string }> {
    await tx.$executeRaw`SELECT id FROM staff WHERE id = ${requestingUserId}::uuid AND organization_id = ${organizationId}::uuid FOR SHARE`;
    const actor = await tx.staff.findFirst({
      where: {
        id: requestingUserId,
        organizationId,
        isActive: true,
        role: { in: ['org_admin', 'branch_manager'] },
      },
      select: { role: true, branchId: true },
    });
    if (!actor)
      throw new ForbiddenException('Staff directory access is not permitted');
    if (actor.role === 'branch_manager') {
      if (!actor.branchId)
        throw new ForbiddenException('Branch manager has no assigned branch');
      return { organizationId, branchId: actor.branchId };
    }
    return { organizationId };
  }

  async create(
    organizationId: string,
    dto: CreateStaffDto,
    requestingUserId: string,
  ) {
    let createdAuthUserId: string | undefined;
    const attemptId = randomUUID();
    try {
      return await this.tenantPrisma.run(
        organizationId,
        async (tx) => {
          await tx.$executeRaw`SELECT id FROM staff WHERE id = ${requestingUserId}::uuid AND organization_id = ${organizationId}::uuid FOR SHARE`;
          const actor = await tx.staff.findFirst({
            where: {
              id: requestingUserId,
              organizationId,
              isActive: true,
              role: 'org_admin',
            },
            select: { id: true },
          });
          if (!actor)
            throw new ForbiddenException('Staff creation is not permitted');
          await this.validateBranch(
            tx,
            organizationId,
            dto.branchId,
            dto.role,
            true,
          );
          const lockKey = provisioningLockKey(attemptId);
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
          const { data, error } =
            await this.supabaseAdmin.auth.admin.createUser({
              email: dto.email,
              email_confirm: false,
              user_metadata: { full_name: dto.fullName },
              app_metadata: {
                pigmie_provisioning_attempt: attemptId,
                pigmie_organization_id: organizationId,
              },
            });
          if (
            error &&
            ['email_exists', 'user_already_exists'].includes(error.code ?? '')
          )
            throw new ConflictException(
              'This email already has an account. Check the existing staff record or use the controlled account recovery process; do not create it again.',
            );
          if (error || !data.user)
            throw new InternalServerErrorException(
              'Provider account creation failed',
            );
          createdAuthUserId = data.user.id;
          const staff = await tx.staff.create({
            select: publicStaffSelect,
            data: {
              organizationId,
              authUserId: createdAuthUserId,
              fullName: dto.fullName,
              email: dto.email,
              phone: dto.phone,
              role: dto.role,
              branchId: dto.branchId,
              employeeCode: dto.employeeCode,
              isActive: true,
            },
          });
          return {
            ...staff,
            invitation:
              process.env.APP_ENV === 'staging'
                ? { status: 'not_sent', reason: 'staging_delivery_suppressed' }
                : { status: 'not_sent', reason: 'activation_required' },
          };
        },
        { timeout: 30000, maxWait: 10000 },
      );
    } catch (error) {
      if (createdAuthUserId) {
        try {
          const cleanup =
            await this.supabaseAdmin.auth.admin.deleteUser(createdAuthUserId);
          if (cleanup.error) throw new Error('Cleanup failed');
        } catch {
          throw new InternalServerErrorException(
            'Staff provisioning failed; provider reconciliation is required',
          );
        }
      }
      if (
        error instanceof ForbiddenException ||
        error instanceof BadRequestException ||
        error instanceof ConflictException ||
        error instanceof InternalServerErrorException
      )
        throw error;
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException(
          'Staff with these details already exists. Review the existing record before trying again.',
        );
      throw new InternalServerErrorException('Staff provisioning failed');
    }
  }

  private async lockMutationActor(
    tx: Prisma.TransactionClient,
    organizationId: string,
    id: string,
    requestingUserId: string,
  ) {
    await tx.$executeRaw`SELECT id FROM staff WHERE organization_id = ${organizationId}::uuid AND id IN (${id}::uuid, ${requestingUserId}::uuid) ORDER BY id FOR UPDATE`;
    const actor = await tx.staff.findFirst({
      where: {
        id: requestingUserId,
        organizationId,
        isActive: true,
        role: { in: ['org_admin', 'branch_manager', 'agent', 'accountant'] },
      },
      select: { id: true, role: true },
    });
    if (!actor) throw new ForbiddenException('Staff mutation is not permitted');
    return actor;
  }

  private async readAccountSetup(
    tx: Prisma.TransactionClient,
    organizationId: string,
    id: string,
    actorId: string,
  ) {
    const actor = await this.lockMutationActor(tx, organizationId, id, actorId);
    if (actor.role !== 'org_admin')
      throw new ForbiddenException(
        'Account setup requires an organization administrator',
      );
    const staff = await tx.staff.findUnique({
      where: { id, organizationId },
      select: publicStaffSelect,
    });
    if (!staff) throw new NotFoundException('Staff not found');
    if (!staff.isActive)
      throw new ConflictException('Restore staff access before account setup');
    const result = await this.supabaseAdmin.auth.admin
      .getUserById(staff.authUserId)
      .catch(() => {
        throw new InternalServerErrorException(
          'Account status is unavailable; no email was requested',
        );
      });
    const identity = result.data?.user;
    if (result.error || !identity)
      throw new InternalServerErrorException(
        'Account status is unavailable; no email was requested',
      );
    if (
      identity.id !== staff.authUserId ||
      identity.email?.toLowerCase() !== staff.email.toLowerCase()
    )
      throw new ConflictException(
        'Account identity mismatch requires operator review',
      );
    const bannedUntil = (identity as { banned_until?: string }).banned_until;
    if (
      bannedUntil &&
      (!Number.isFinite(Date.parse(bannedUntil)) ||
        Date.parse(bannedUntil) > Date.now())
    )
      throw new ConflictException(
        'Provider account restriction requires operator review',
      );
    const confirmed = !!identity.email_confirmed_at;
    if (
      identity.app_metadata.pigmie_organization_id !== undefined &&
      identity.app_metadata.pigmie_organization_id !== organizationId
    )
      throw new ConflictException('Account ownership requires operator review');
    if (
      !confirmed &&
      (identity.app_metadata.pigmie_organization_id !== organizationId ||
        typeof identity.app_metadata.pigmie_provisioning_attempt !== 'string')
    )
      throw new ConflictException(
        'Unconfirmed account ownership requires operator review',
      );
    const rawJournal: unknown = identity.app_metadata.pigmie_delivery_journal;
    type Attempt = {
      id: string;
      at: string;
      kind: 'invitation' | 'recovery';
      status: 'unknown' | 'requested';
    };
    const valid = (value: unknown): value is Attempt => {
      if (!value || typeof value !== 'object') return false;
      const item = value as Record<string, unknown>;
      return (
        typeof item.id === 'string' &&
        typeof item.at === 'string' &&
        Number.isFinite(Date.parse(item.at)) &&
        ['invitation', 'recovery'].includes(String(item.kind)) &&
        ['unknown', 'requested'].includes(String(item.status))
      );
    };
    if (
      rawJournal !== undefined &&
      (!Array.isArray(rawJournal) || !rawJournal.every(valid))
    )
      throw new ConflictException(
        'Account delivery journal requires operator review',
      );
    const journal: Attempt[] = rawJournal ?? [];
    return { staff, identity, journal, confirmed };
  }

  /** Trusted staging operator review only; deliberately not exposed by a controller. */
  async reconcileRejectedInvitation(
    organizationId: string,
    id: string,
    actorId: string,
    attemptId: string,
    evidenceReference: string,
  ) {
    if (
      process.env.APP_ENV !== 'staging' ||
      process.env.STAFF_INVITATIONS_ENABLED === 'true'
    )
      throw new ForbiddenException(
        'Pause staging account-email delivery before review',
      );
    if (!/^[a-z0-9][a-z0-9_-]{7,119}$/.test(evidenceReference))
      throw new BadRequestException(
        'A non-secret provider evidence reference is required',
      );
    return this.tenantPrisma.run(
      organizationId,
      async (tx) => {
        const { staff, identity, journal, confirmed } =
          await this.readAccountSetup(tx, organizationId, id, actorId);
        const last = journal[journal.length - 1];
        if (
          !last ||
          last.id !== attemptId ||
          last.status !== 'unknown' ||
          last.kind !== 'invitation' ||
          confirmed ||
          identity.invited_at ||
          identity.confirmation_sent_at
        )
          throw new ConflictException(
            'This attempt cannot be reconciled as a pre-delivery rejection',
          );
        const prior = await tx.auditLog.findFirst({
          where: {
            organizationId,
            entityType: 'staff',
            entityId: id,
            action: 'staff.accountSetup.rejected',
            newValue: { path: ['attemptId'], equals: last.id },
          },
          select: { id: true },
        });
        if (prior)
          throw new ConflictException('This attempt was already reviewed');
        await tx.auditLog.create({
          data: {
            organizationId,
            actorStaffId: actorId,
            action: 'staff.accountSetup.rejected',
            entityType: 'staff',
            entityId: staff.id,
            oldValue: { attemptId: last.id, status: last.status, at: last.at },
            newValue: {
              attemptId: last.id,
              status: 'failed',
              reason: 'smtp_authentication_rejected',
              evidenceReference,
              source: 'user_authorized_local_staging_operator',
            },
            ipAddress: null,
            userAgent: 'Authorized local staging operator',
          },
        });
        return {
          status: 'failed',
          originalAttemptPreserved: true,
          emailRequested: false,
        };
      },
      { timeout: 30000, maxWait: 10000 },
    );
  }

  async accountSetup(
    organizationId: string,
    id: string,
    actorId: string,
    send = false,
  ) {
    return this.tenantPrisma.run(
      organizationId,
      async (tx) => {
        const { staff, identity, journal, confirmed } =
          await this.readAccountSetup(tx, organizationId, id, actorId);
        const last = journal[journal.length - 1];
        const retryAt = last
          ? new Date(Date.parse(last.at) + 15 * 60_000).toISOString()
          : null;
        const resolution =
          last?.status === 'unknown'
            ? await tx.auditLog.findFirst({
                where: {
                  organizationId,
                  entityType: 'staff',
                  entityId: id,
                  action: 'staff.accountSetup.rejected',
                  newValue: { path: ['attemptId'], equals: last.id },
                },
                select: { id: true },
              })
            : null;
        const status = resolution ? 'failed' : (last?.status ?? 'not_sent');
        const enabled = staffInvitationDeliveryEnabled(staff.email);
        const view = () => ({
          emailConfirmed: confirmed,
          status,
          kind: confirmed ? 'recovery' : 'invitation',
          requestedAt: last?.at ?? null,
          retryAt,
          deliveryEnabled: enabled,
          canRequest:
            enabled &&
            status !== 'unknown' &&
            (!retryAt || Date.parse(retryAt) <= Date.now()),
        });
        if (!send) return view();
        if (!enabled)
          return {
            ...view(),
            reason:
              process.env.APP_ENV === 'staging'
                ? 'staging_delivery_suppressed'
                : 'delivery_disabled',
          };
        if (!view().canRequest)
          throw new ConflictException(
            status === 'unknown'
              ? 'Delivery outcome is unknown. Operator review is required before retrying.'
              : 'Wait fifteen minutes before requesting another account email',
          );
        const origin = process.env.CORS_ORIGIN;
        let redirect: string;
        try {
          const url = new URL(origin ?? '');
          if (
            url.origin !== origin ||
            url.username ||
            url.password ||
            (url.protocol !== 'https:' &&
              !(
                (process.env.NODE_ENV !== 'production' ||
                  process.env.APP_ENV === 'staging') &&
                process.env.APP_ENV !== 'production' &&
                url.protocol === 'http:' &&
                ['localhost', '127.0.0.1'].includes(url.hostname)
              ))
          )
            throw new Error();
          redirect = url.origin + '/update-password';
        } catch {
          throw new BadRequestException(
            'A verified application origin is required for account email',
          );
        }
        const attempt: (typeof journal)[number] = {
          id: randomUUID(),
          at: new Date().toISOString(),
          kind: confirmed ? 'recovery' : 'invitation',
          status: 'unknown',
        };
        const history = [...journal.slice(-15), attempt];
        const persist = async () => {
          const write = await this.supabaseAdmin.auth.admin.updateUserById(
            staff.authUserId,
            {
              app_metadata: {
                ...identity.app_metadata,
                pigmie_delivery_journal: history,
              },
            },
          );
          if (write.error || write.data.user?.id !== staff.authUserId)
            throw new Error('Journal persistence failed');
        };
        try {
          await persist();
        } catch {
          throw new InternalServerErrorException(
            'Account email was not requested because delivery tracking could not be saved',
          );
        }
        try {
          if (confirmed) {
            const delivery =
              await this.supabaseAdmin.auth.resetPasswordForEmail(staff.email, {
                redirectTo: redirect,
              });
            if (delivery.error) throw new Error('Delivery uncertain');
          } else {
            const delivery =
              await this.supabaseAdmin.auth.admin.inviteUserByEmail(
                staff.email,
                { redirectTo: redirect },
              );
            if (delivery.error || delivery.data.user?.id !== staff.authUserId)
              throw new Error('Delivery uncertain');
          }
          attempt.status = 'requested';
          await persist();
          return {
            ...view(),
            status: 'requested',
            kind: attempt.kind,
            requestedAt: attempt.at,
            retryAt: new Date(
              Date.parse(attempt.at) + 15 * 60_000,
            ).toISOString(),
            canRequest: false,
          };
        } catch {
          // The pre-send marker survives crashes and database rollback. Never resend automatically.
          return {
            ...view(),
            status: 'unknown',
            kind: attempt.kind,
            requestedAt: attempt.at,
            canRequest: false,
          };
        }
      },
      { timeout: 60000, maxWait: 10000 },
    );
  }

  async update(
    organizationId: string,
    id: string,
    dto: UpdateStaffDto,
    requestingUserId: string,
  ) {
    return this.tenantPrisma.run(organizationId, async (tx) => {
      const actor = await this.lockMutationActor(
        tx,
        organizationId,
        id,
        requestingUserId,
      );
      if (
        actor.role !== 'org_admin' &&
        (actor.id !== id || Object.keys(dto).some((key) => key !== 'phone'))
      )
        throw new ForbiddenException(
          'You can only update your own phone number',
        );
      const staff = await tx.staff.findUnique({
        where: { id, organizationId },
        select: publicStaffSelect,
      });
      if (!staff) throw new NotFoundException('Staff not found');

      await this.assertNotSoleActiveAdmin(
        tx,
        organizationId,
        staff,
        dto.role ?? staff.role,
        dto.isActive ?? staff.isActive,
      );

      if (
        dto.branchId !== undefined ||
        dto.role !== undefined ||
        dto.isActive === true
      ) {
        await this.validateBranch(
          tx,
          organizationId,
          dto.branchId === undefined ? staff.branchId : dto.branchId,
          dto.role ?? staff.role,
          dto.isActive ?? staff.isActive,
        );
      }

      return tx.staff.update({
        select: publicStaffSelect,
        where: { id, organizationId },
        data: dto,
      });
    });
  }

  async updateOwnPhone(organizationId: string, id: string, phone: string) {
    return this.update(organizationId, id, { phone }, id);
  }

  async remove(organizationId: string, id: string, requestingUserId: string) {
    return this.tenantPrisma.run(organizationId, async (tx) => {
      const actor = await this.lockMutationActor(
        tx,
        organizationId,
        id,
        requestingUserId,
      );
      if (actor.role !== 'org_admin')
        throw new ForbiddenException('Staff removal is not permitted');
      const staff = await tx.staff.findUnique({
        where: { id, organizationId },
        select: publicStaffSelect,
      });
      if (!staff) throw new NotFoundException('Staff not found');

      await this.assertNotSoleActiveAdmin(
        tx,
        organizationId,
        staff,
        staff.role,
        false,
      );

      return tx.staff.update({
        select: publicStaffSelect,
        where: { id, organizationId },
        data: { isActive: false },
      });
    });
  }

  private async assertNotSoleActiveAdmin(
    tx: Prisma.TransactionClient,
    organizationId: string,
    staff: { id: string; role: UserRole; isActive: boolean },
    nextRole: UserRole,
    nextIsActive: boolean,
  ) {
    if (
      staff.role === 'org_admin' &&
      staff.isActive &&
      (nextRole !== 'org_admin' || !nextIsActive)
    ) {
      await tx.$executeRaw`SELECT id FROM staff WHERE organization_id = ${organizationId}::uuid AND role = 'org_admin' AND is_active = true ORDER BY id FOR UPDATE`;
      const otherActiveAdmins = await tx.staff.count({
        where: {
          organizationId,
          role: 'org_admin',
          isActive: true,
          id: { not: staff.id },
        },
      });
      if (otherActiveAdmins === 0) {
        throw new BadRequestException(
          'Cannot deactivate or demote the sole active organization administrator',
        );
      }
    }
  }

  private async validateBranch(
    tx: Prisma.TransactionClient,
    organizationId: string,
    branchId: string | null | undefined,
    role: string,
    isActive: boolean,
  ) {
    if (role === 'branch_manager' && isActive && !branchId)
      throw new BadRequestException(
        'An active branch manager requires a branch',
      );
    if (
      branchId &&
      !(await tx.branch.findFirst({
        where: { id: branchId, organizationId },
        select: { id: true },
      }))
    ) {
      throw new BadRequestException(
        'Branch does not belong to this organization',
      );
    }
  }
}
