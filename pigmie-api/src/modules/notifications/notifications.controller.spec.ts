import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  ParseUUIDPipe,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

jest.mock('../../common/guards/supabase-auth.guard', () => ({
  SupabaseAuthGuard: class {},
}));

import { AUDIT_ACTION_KEY } from '../../common/decorators/audit-action.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { RequestUser } from '../../common/types/request-user.type';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { SmsService } from './sms.service';

describe('NotificationsController access control and validation', () => {
  const guard = new RolesGuard(new Reflector());
  const notificationsService = {
    subscribe: jest.fn().mockResolvedValue({ success: true }),
    unsubscribe: jest.fn().mockResolvedValue({ success: true }),
    getVapidPublicKey: jest.fn().mockReturnValue('synthetic-public-key'),
    getNotifications: jest.fn().mockResolvedValue({ data: [], meta: {} }),
    markAsRead: jest.fn().mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
      isRead: true,
    }),
    markAllAsRead: jest.fn().mockResolvedValue({ count: 2 }),
    authorizeSmsRecipients: jest.fn().mockResolvedValue(undefined),
  };
  const smsService = {
    sendSMS: jest.fn().mockResolvedValue(true),
    sendBulkSMS: jest
      .fn()
      .mockResolvedValue({ success: true, count: 1, sent: 1, failed: 0 }),
  };
  const controller = new NotificationsController(
    notificationsService as unknown as NotificationsService,
    smsService as unknown as SmsService,
  );

  function contextFor(
    handlerName: keyof NotificationsController,
    user?: RequestUser,
  ) {
    const handler = Object.getOwnPropertyDescriptor(
      NotificationsController.prototype,
      handlerName,
    )!.value as (...args: unknown[]) => unknown;
    return {
      getClass: () => NotificationsController,
      getHandler: () => handler,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
  }

  const customer: RequestUser = {
    type: 'customer',
    id: 'customer-1',
    organizationId: 'org-1',
  };
  const agent: RequestUser = {
    type: 'staff',
    id: 'staff-agent',
    organizationId: 'org-1',
    role: 'agent',
    branchId: 'branch-1',
  };
  const manager: RequestUser = {
    type: 'staff',
    id: 'staff-manager',
    organizationId: 'org-1',
    role: 'branch_manager',
    branchId: 'branch-1',
  };
  const unprovisioned: RequestUser = {
    type: 'unprovisioned',
    authUserId: 'auth-unprovisioned',
  };

  it.each<keyof NotificationsController>([
    'subscribe',
    'unsubscribe',
    'getVapidPublicKey',
    'getNotifications',
    'markAsRead',
    'markAllAsRead',
  ])(
    'permits provisioned customers and staff on %s while rejecting unprovisioned users',
    (handler) => {
      expect(guard.canActivate(contextFor(handler, customer))).toBe(true);
      expect(guard.canActivate(contextFor(handler, agent))).toBe(true);
      expect(() =>
        guard.canActivate(contextFor(handler, unprovisioned)),
      ).toThrow(UnauthorizedException);
    },
  );

  it.each<keyof NotificationsController>(['sendSms', 'sendBulkReminders'])(
    'restricts %s to org_admin and branch_manager',
    (handler) => {
      expect(() => guard.canActivate(contextFor(handler, customer))).toThrow(
        ForbiddenException,
      );
      expect(() => guard.canActivate(contextFor(handler, agent))).toThrow(
        ForbiddenException,
      );
      expect(guard.canActivate(contextFor(handler, manager))).toBe(true);
    },
  );

  it('validates UUID ids with ParseUUIDPipe on PATCH :id/read', async () => {
    const pipe = new ParseUUIDPipe();
    await expect(
      pipe.transform('not-a-uuid', { type: 'param', data: 'id' }),
    ).rejects.toThrow(BadRequestException);
    const validId = '11111111-1111-4111-8111-111111111111';
    await expect(
      pipe.transform(validId, { type: 'param', data: 'id' }),
    ).resolves.toBe(validId);
    await expect(controller.markAsRead(validId, customer)).resolves.toEqual({
      id: validId,
      isRead: true,
    });
    expect(notificationsService.markAsRead).toHaveBeenCalledWith(
      'org-1',
      validId,
      'customer',
      'customer-1',
    );
  });

  it('attaches AuditAction and tighter Throttle metadata to SMS routes', () => {
    const smsHandler = Object.getOwnPropertyDescriptor(
      NotificationsController.prototype,
      'sendSms',
    )!.value as object;
    const bulkHandler = Object.getOwnPropertyDescriptor(
      NotificationsController.prototype,
      'sendBulkReminders',
    )!.value as object;

    expect(Reflect.getMetadata(AUDIT_ACTION_KEY, smsHandler)).toBe(
      'notification.sms_send',
    );
    expect(Reflect.getMetadata(AUDIT_ACTION_KEY, bulkHandler)).toBe(
      'notification.sms_bulk_send',
    );
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', smsHandler)).toBe(10);
    expect(Reflect.getMetadata('THROTTLER:TTLdefault', smsHandler)).toBe(60000);
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', bulkHandler)).toBe(3);
    expect(Reflect.getMetadata('THROTTLER:TTLdefault', bulkHandler)).toBe(
      60000,
    );
  });
});
