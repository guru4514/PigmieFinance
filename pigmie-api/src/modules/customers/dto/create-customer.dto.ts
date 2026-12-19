import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { IdProofType } from '@prisma/client';

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateCustomerDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  phone: string;

  @IsOptional()
  @Transform(trimString)
  @IsEmail()
  @IsString()
  @MaxLength(255)
  email?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  address?: string;

  @IsOptional() @IsEnum(IdProofType) idProofType?: IdProofType;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  idProofNumber?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  dateOfBirth?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(30)
  gender?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  guarantorName?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(30)
  guarantorPhone?: string;

  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsUUID() assignedAgentId?: string;
}
