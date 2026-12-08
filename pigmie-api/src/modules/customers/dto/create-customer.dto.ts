import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  IsEmail,
  Matches,
} from 'class-validator';
import { IdProofType } from '@prisma/client';

export class CreateCustomerDto {
  @IsString() fullName: string;
  @IsString() phone: string;
  @IsOptional() @IsEmail() @IsString() email?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsEnum(IdProofType) idProofType?: IdProofType;
  @IsOptional() @IsString() idProofNumber?: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  dateOfBirth?: string;
  @IsOptional() @IsString() gender?: string;
  @IsOptional() @IsString() guarantorName?: string;
  @IsOptional() @IsString() guarantorPhone?: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsUUID() assignedAgentId?: string;
}
