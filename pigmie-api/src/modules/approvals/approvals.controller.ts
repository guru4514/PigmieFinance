import {
  Controller,
  Get,
  Post,
  Param,
  ParseUUIDPipe,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  ForbiddenException,
} from '@nestjs/common';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../common/types/request-user.type';
import { ApprovalsService } from './approvals.service';
import { CreateApprovalDto } from './dto/create-approval.dto';
import { ReviewApprovalDto } from './dto/review-approval.dto';
import { QueryApprovalsDto } from './dto/query-approvals.dto';
import { AuditAction } from '../../common/decorators/audit-action.decorator';

@Controller('approvals')
@UseGuards(SupabaseAuthGuard, RolesGuard)
export class ApprovalsController {
  constructor(private readonly approvalsService: ApprovalsService) {}

  @Post()
  @Roles('org_admin', 'branch_manager', 'agent')
  @AuditAction('approval.create')
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateApprovalDto,
  ) {
    if (user.type !== 'staff') throw new ForbiddenException();
    return this.approvalsService.create(user.organizationId, user.id, dto);
  }

  @Get('pending/count')
  @Roles('org_admin', 'branch_manager')
  async getPendingCount(@CurrentUser() user: AuthenticatedUser) {
    return this.approvalsService.getPendingCount(user.organizationId, user);
  }

  @Get()
  @Roles('org_admin', 'branch_manager', 'agent')
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryApprovalsDto,
  ) {
    return this.approvalsService.findAll(user.organizationId, query, user);
  }

  @Get(':id')
  @Roles('org_admin', 'branch_manager', 'agent')
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.approvalsService.findOne(user.organizationId, id, user);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @Roles('org_admin', 'branch_manager')
  @AuditAction('approval.approve')
  async approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    if (user.type !== 'staff') throw new ForbiddenException();
    return this.approvalsService.approve(user.organizationId, id, user.id);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @Roles('org_admin', 'branch_manager')
  @AuditAction('approval.reject')
  async reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReviewApprovalDto,
  ) {
    if (user.type !== 'staff') throw new ForbiddenException();
    return this.approvalsService.reject(user.organizationId, id, user.id, dto);
  }
}
