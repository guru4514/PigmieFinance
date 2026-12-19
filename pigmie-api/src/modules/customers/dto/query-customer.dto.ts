import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { KycStatus } from '@prisma/client';

export class QueryCustomerDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number =
    20;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsUUID() agentId?: string;
  @IsOptional() @IsEnum(KycStatus) kycStatus?: KycStatus;

  @IsOptional()
  @Transform(({ obj }: { obj: Record<string, unknown> }): unknown => {
    const raw = obj.isActive;
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return raw;
  })
  @IsBoolean()
  isActive?: boolean;
}
