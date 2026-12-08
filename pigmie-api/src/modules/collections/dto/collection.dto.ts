import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsUUID,
  IsNumber,
  IsPositive,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsLatitude,
  IsLongitude,
  IsArray,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CollectionMethod as CollectionMethodEnum } from '@prisma/client';
export { CollectionMethod as CollectionMethodEnum } from '@prisma/client';

export class CreateCollectionDto {
  @IsUUID()
  clientGeneratedId: string;

  @IsUUID()
  loanId: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  collectionDate: string;

  @IsDateString()
  collectedAt: string;

  @IsEnum(CollectionMethodEnum)
  collectionMethod: CollectionMethodEnum;

  @IsOptional()
  @IsLatitude()
  latitude?: number;

  @IsOptional()
  @IsLongitude()
  longitude?: number;

  @IsOptional()
  @IsString()
  photoUrl?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class SyncCollectionsDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateCollectionDto)
  collections: CreateCollectionDto[];
}

export class ReverseCollectionDto {
  @IsString()
  reason: string;
}

export class DueDateQueryDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date?: string;
}

export class QueryCollectionDto {
  @IsOptional()
  @IsUUID()
  loanId?: string;

  @IsOptional()
  @IsUUID()
  agentId?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  dateFrom?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  dateTo?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
