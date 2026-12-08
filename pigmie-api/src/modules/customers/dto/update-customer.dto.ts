import {
  IsBoolean,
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

const emptyStringToNull = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
};

export class UpdateCustomerDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @Transform(emptyStringToNull)
  @IsEmail()
  @IsString()
  @MaxLength(255)
  email?: string | null;

  @IsOptional()
  @Transform(emptyStringToNull)
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @IsOptional()
  @Transform(emptyStringToNull)
  @IsEnum(IdProofType)
  idProofType?: IdProofType | null;

  @IsOptional()
  @Transform(emptyStringToNull)
  @IsString()
  @MaxLength(100)
  idProofNumber?: string | null;

  @IsOptional()
  @Transform(emptyStringToNull)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  dateOfBirth?: string | null;

  @IsOptional()
  @Transform(emptyStringToNull)
  @IsString()
  @MaxLength(30)
  gender?: string | null;

  @IsOptional()
  @Transform(emptyStringToNull)
  @IsString()
  @MaxLength(120)
  guarantorName?: string | null;

  @IsOptional()
  @Transform(emptyStringToNull)
  @IsString()
  @MaxLength(30)
  guarantorPhone?: string | null;

  @IsOptional()
  @Transform(emptyStringToNull)
  @IsUUID()
  branchId?: string | null;

  @IsOptional()
  @Transform(emptyStringToNull)
  @IsUUID()
  assignedAgentId?: string | null;

  @IsOptional()
  @Transform(({ obj }: { obj: Record<string, unknown> }) => obj.isActive)
  @IsBoolean()
  isActive?: boolean;
}
