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
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { RecordAccessGuard } from '../../common/guards/record-access.guard';
import { RecordAccess } from '../../common/decorators/record-access.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuditAction } from '../../common/decorators/audit-action.decorator';
import { AuthenticatedUser } from '../../common/types/request-user.type';
import { LoansService } from './loans.service';
import { PdfService } from './pdf.service';
import { CreateLoanDto, PreviewLoanDto } from './dto/create-loan.dto';
import { CloseLoanDto } from './dto/close-loan.dto';
import { DisburseLoanDto } from './dto/disburse-loan.dto';
import { RejectLoanDto } from './dto/reject-loan.dto';
import { WriteOffLoanDto } from './dto/write-off-loan.dto';
import { QueryLoanDto } from './dto/query-loan.dto';
import { RestructureLoanDto } from './dto/restructure-loan.dto';

@Controller('loans')
@UseGuards(SupabaseAuthGuard, RolesGuard, RecordAccessGuard)
@RecordAccess({ resource: 'loan' })
export class LoansController {
  constructor(
    private readonly loansService: LoansService,
    private readonly pdfService: PdfService,
  ) {}

  @Get()
  @Roles('org_admin', 'branch_manager', 'agent', 'accountant')
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryLoanDto,
  ) {
    return this.loansService.findAll(user.organizationId, user, query);
  }

  @Get(':id')
  @Roles('org_admin', 'branch_manager', 'agent', 'accountant')
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.loansService.findOne(user.organizationId, id);
  }

  @Post()
  @RecordAccess({ resource: 'customer', source: 'body', field: 'customerId' })
  @Roles('org_admin', 'branch_manager', 'agent')
  @AuditAction('loan.create')
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateLoanDto,
  ) {
    return this.loansService.create(user.organizationId, user.id, dto);
  }

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @RecordAccess({ resource: 'customer', source: 'body', field: 'customerId' })
  @Roles('org_admin', 'branch_manager', 'agent')
  async preview(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: PreviewLoanDto,
  ) {
    return this.loansService.preview(user.organizationId, user.id, dto);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @Roles('org_admin', 'branch_manager')
  @AuditAction('loan.approve')
  async approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.loansService.approve(user.organizationId, id, user.id);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @Roles('org_admin', 'branch_manager')
  @AuditAction('loan.reject')
  async reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RejectLoanDto,
  ) {
    return this.loansService.reject(
      user.organizationId,
      id,
      user.id,
      dto.reason,
    );
  }

  @Post(':id/disburse')
  @HttpCode(HttpStatus.OK)
  @Roles('org_admin', 'branch_manager')
  @AuditAction('loan.disburse')
  async disburse(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: DisburseLoanDto,
  ) {
    return this.loansService.disburse(
      user.organizationId,
      id,
      dto.startDate,
      user.id,
    );
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @Roles('org_admin', 'branch_manager')
  @AuditAction('loan.close')
  async close(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: CloseLoanDto,
  ) {
    return this.loansService.close(user.organizationId, id, user.id, body);
  }

  @Get(':id/pre-closure')
  @Roles('org_admin', 'branch_manager', 'agent', 'accountant')
  async getPreClosureDetails(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.loansService.getPreClosureDetails(user.organizationId, id);
  }

  @Post(':id/write-off')
  @HttpCode(HttpStatus.OK)
  @Roles('org_admin')
  @AuditAction('loan.write_off')
  async writeOff(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: WriteOffLoanDto,
  ) {
    return this.loansService.writeOff(
      user.organizationId,
      id,
      dto.reason,
      user.id,
    );
  }

  @Post(':id/mark-default')
  @HttpCode(HttpStatus.OK)
  @Roles('org_admin', 'branch_manager')
  @AuditAction('loan.mark_default')
  async markDefault(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.loansService.markDefault(user.organizationId, id, user.id);
  }

  @Get(':id/schedule')
  @Roles('org_admin', 'branch_manager', 'agent', 'accountant')
  async getSchedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.loansService.getSchedule(user.organizationId, id);
  }

  @Post(':id/restructure')
  @HttpCode(HttpStatus.OK)
  @Roles('org_admin', 'branch_manager')
  @AuditAction('loan.restructured')
  async restructure(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RestructureLoanDto,
  ) {
    return this.loansService.restructure(user.organizationId, id, user.id, dto);
  }

  @Get(':id/statement')
  @Roles('org_admin', 'branch_manager', 'accountant', 'agent')
  async getStatement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    const buffer = await this.pdfService.generateLoanStatement(
      id,
      user.organizationId,
    );
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="loan-statement-${id}.pdf"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }
}
