import {
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApprovalActionType, Prisma } from '@prisma/client';

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateApprovalDto {
  @IsEnum(ApprovalActionType)
  @IsNotEmpty()
  actionType: ApprovalActionType;

  @IsObject()
  @IsNotEmpty()
  payload: Prisma.InputJsonObject;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  entityType: string;

  @IsUUID()
  @IsNotEmpty()
  entityId: string;
}
