import {
  Controller,
  ForbiddenException,
  Get,
  Patch,
  Post,
  Param,
  ParseUUIDPipe,
  UseGuards,
  Query,
  Body,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../common/types/request-user.type';
import { NotificationsService } from './notifications.service';
import { SmsService } from './sms.service';
import { IsOptional, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { SendSmsDto, BulkSmsDto } from './sms.dto';
import { AllowAnyRole } from '../../common/decorators/allow-any-role.decorator';
import { AuditAction } from '../../common/decorators/audit-action.decorator';

import { Roles } from '../../common/decorators/roles.decorator';

import { RolesGuard } from '../../common/guards/roles.guard';

export class NotificationQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number =
    20;
}

@Controller('notifications')
@UseGuards(SupabaseAuthGuard, RolesGuard)
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly smsService: SmsService,
  ) {}

  @Post('subscribe')
  @AllowAnyRole()
  async subscribe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() subscriptionData: unknown,
  ) {
    return this.notificationsService.subscribe(
      user.organizationId,
      user.type,
      user.id,
      subscriptionData,
    );
  }

  @Post('unsubscribe')
  @AllowAnyRole()
  async unsubscribe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() subscriptionData: unknown,
  ) {
    return this.notificationsService.unsubscribe(
      user.organizationId,
      user.type,
      user.id,
      subscriptionData,
    );
  }

  @Get('vapid-public-key')
  @AllowAnyRole()
  getVapidPublicKey() {
    return { publicKey: this.notificationsService.getVapidPublicKey() };
  }

  @Get()
  @AllowAnyRole()
  async getNotifications(
    @Query() query: NotificationQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.notificationsService.getNotifications(
      user.organizationId,
      user.type,
      user.id,
      query,
    );
  }

  @Patch(':id/read')
  @AllowAnyRole()
  async markAsRead(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.notificationsService.markAsRead(
      user.organizationId,
      id,
      user.type,
      user.id,
    );
  }

  @Patch('read-all')
  @AllowAnyRole()
  async markAllAsRead(@CurrentUser() user: AuthenticatedUser) {
    return this.notificationsService.markAllAsRead(
      user.organizationId,
      user.type,
      user.id,
    );
  }

  @Post('send-sms')
  @Roles('org_admin', 'branch_manager')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @AuditAction('notification.sms_send')
  async sendSms(
    @Body() data: SendSmsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff') {
      throw new ForbiddenException('SMS sending is not permitted');
    }
    await this.notificationsService.authorizeSmsRecipients(
      user.organizationId,
      user.id,
      [data.phone],
    );
    const success = await this.smsService.sendSMS(data.phone, data.message);
    return { success };
  }

  @Post('send-bulk-reminders')
  @Roles('org_admin', 'branch_manager')
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @AuditAction('notification.sms_bulk_send')
  async sendBulkReminders(
    @Body() data: BulkSmsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff') {
      throw new ForbiddenException('SMS sending is not permitted');
    }
    await this.notificationsService.authorizeSmsRecipients(
      user.organizationId,
      user.id,
      data.recipients.map((recipient) => recipient.phone),
    );
    return this.smsService.sendBulkSMS(data.recipients);
  }
}
