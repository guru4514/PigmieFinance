import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsEnum,
  IsNumber,
  IsPositive,
  IsInt,
  Min,
  Max,
  IsOptional,
  IsBoolean,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { InterestType, CollectionFrequency, LateFeeType } from '@prisma/client';

export class UpdateLoanProductDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }): unknown =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;
  @IsOptional() @IsEnum(InterestType) interestType?: InterestType;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  @Max(1000)
  interestRateAnnual?: number;
  @IsOptional()
  @IsEnum(CollectionFrequency)
  collectionFrequency?: CollectionFrequency;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  minAmount?: number;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  maxAmount?: number;
  @IsOptional() @IsInt() @Min(1) minTenure?: number;
  @IsOptional() @IsInt() @Min(1) maxTenure?: number;
  @IsOptional() @IsEnum(LateFeeType) lateFeeType?: LateFeeType;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  lateFeeValue?: number;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  processingFee?: number;
  @IsOptional()
  @Transform(({ obj }: { obj: Record<string, unknown> }) => obj.isActive)
  @IsBoolean()
  isActive?: boolean;
}
