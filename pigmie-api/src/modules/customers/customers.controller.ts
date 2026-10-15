import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { CustomersService } from './customers.service';
import { CustomerPdfService } from './customer-pdf.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { QueryCustomerDto } from './dto/query-customer.dto';
import { PortalAccessDto } from './dto/portal-access.dto';
import { ImportCustomersDto } from './dto/import-customers.dto';
import { BulkCreateCustomerDto } from './dto/customer.dto';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { RecordAccessGuard } from '../../common/guards/record-access.guard';
import { RecordAccess } from '../../common/decorators/record-access.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../../common/types/request-user.type';
import { AuditAction } from '../../common/decorators/audit-action.decorator';
import { Throttle } from '@nestjs/throttler';
import {
  CommitContactImportDto,
  PreviewContactImportDto,
} from './dto/contact-import.dto';

@Controller('customers')
@UseGuards(SupabaseAuthGuard, RolesGuard, RecordAccessGuard)
@RecordAccess({ resource: 'customer' })
export class CustomersController {
  constructor(
    private readonly customersService: CustomersService,
    private readonly customerPdfService: CustomerPdfService,
  ) {}

  @Get()
  @Roles('org_admin', 'branch_manager', 'agent', 'accountant')
  async findAll(
    @Query() query: QueryCustomerDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can access this endpoint');
    return this.customersService.findAll(user.organizationId, query, user);
  }

  @Post()
  @Roles('org_admin', 'branch_manager', 'agent')
  @AuditAction('customer.create')
  async create(
    @Body() dto: CreateCustomerDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can access this endpoint');
    return this.customersService.create(user.organizationId, dto, user);
  }

  @Post('import/preview')
  @Roles('org_admin', 'branch_manager')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  async previewContactImport(
    @Body() dto: PreviewContactImportDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can import contacts');
    return this.customersService.previewContactImport(
      user.organizationId,
      dto,
      user,
    );
  }

  @Post('import/commit')
  @Roles('org_admin', 'branch_manager')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async commitContactImport(
    @Body() dto: CommitContactImportDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can import contacts');
    // The workflow persists its exact receipt/audit inside the contact transaction.
    return this.customersService.commitContactImport(
      user.organizationId,
      dto,
      user,
    );
  }

  @Post('import')
  @Roles('org_admin')
  @AuditAction('customer.import')
  async importCustomers(
    @Body() dto: ImportCustomersDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can access this endpoint');
    return this.customersService.importCustomers(
      user.organizationId,
      dto,
      user,
    );
  }

  @Post('bulk')
  @Roles('branch_manager', 'org_admin')
  @AuditAction('customer.bulk_create')
  async bulkCreate(
    @Body() dto: BulkCreateCustomerDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can access this endpoint');
    return this.customersService.bulkCreate(user.organizationId, dto, user);
  }

  @Get('kyc-summary')
  @Roles('org_admin', 'branch_manager', 'agent', 'accountant')
  async getKycSummary(@CurrentUser() user: AuthenticatedUser) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can access this endpoint');
    return this.customersService.getKycSummary(user.organizationId, user);
  }

  @Get(':id')
  @Roles('org_admin', 'branch_manager', 'agent', 'accountant')
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can access this endpoint');
    return this.customersService.findOne(
      user.organizationId,
      id,
      user.role,
      user.id,
    );
  }

  @Patch(':id')
  @Roles('org_admin', 'branch_manager', 'agent')
  @AuditAction('customer.update')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can access this endpoint');
    return this.customersService.update(user.organizationId, id, dto, user);
  }

  @Delete(':id')
  @Roles('org_admin', 'branch_manager')
  @AuditAction('customer.delete')
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can access this endpoint');
    return this.customersService.remove(user.organizationId, id, user.id);
  }

  @Patch(':id/kyc-status')
  @Roles('org_admin', 'branch_manager')
  @AuditAction('customer.update_kyc_status')
  async updateKycStatus(
    @Param('id') id: string,
    @Body('status') status: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can access this endpoint');
    return this.customersService.updateKycStatus(
      user.organizationId,
      id,
      status,
    );
  }

  @Get(':id/loans')
  @Roles('org_admin', 'branch_manager', 'agent', 'accountant')
  async findLoans(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can access this endpoint');
    return this.customersService.findLoans(user.organizationId, id);
  }

  @Post(':id/portal-access')
  @Roles('org_admin', 'branch_manager')
  @AuditAction('customer.grant_portal_access')
  async grantPortalAccess(
    @Param('id') id: string,
    @Body() dto: PortalAccessDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can access this endpoint');
    return this.customersService.grantPortalAccess(
      user.organizationId,
      id,
      dto,
      user.id,
    );
  }

  @Delete(':id/portal-access')
  @Roles('org_admin', 'branch_manager')
  @AuditAction('customer.revoke_portal_access')
  async revokePortalAccess(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can access this endpoint');
    return this.customersService.revokePortalAccess(
      user.organizationId,
      id,
      user.id,
    );
  }

  @Get(':id/passbook')
  @Roles('org_admin', 'branch_manager', 'agent', 'accountant')
  async downloadPassbook(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    if (user.type !== 'staff')
      throw new ForbiddenException('Only staff can access this endpoint');

    // First ensure the staff member can access this customer
    await this.customersService.findOne(
      user.organizationId,
      id,
      user.role,
      user.id,
    );

    const customer = await this.customersService.findOne(
      user.organizationId,
      id,
      user.role,
      user.id,
    );
    const pdfBuffer = await this.customerPdfService.generatePassbook(
      id,
      user.organizationId,
    );

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename=passbook-${customer.fullName.replace(/\s+/g, '_')}.pdf`,
      'Content-Length': pdfBuffer.length,
    });

    res.end(pdfBuffer);
  }
}
