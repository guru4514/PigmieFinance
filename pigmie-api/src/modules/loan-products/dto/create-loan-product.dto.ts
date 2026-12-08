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
} from 'class-validator';
import { Transform } from 'class-transformer';
import { InterestType, CollectionFrequency, LateFeeType } from '@prisma/client';

export class CreateLoanProductDto {
  @Transform(({ value }: { value: unknown }): unknown =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;
  @IsEnum(InterestType) interestType: InterestType;
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  @Max(1000)
  interestRateAnnual: number;
  @IsEnum(CollectionFrequency) collectionFrequency: CollectionFrequency;
  @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() minAmount: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() maxAmount: number;
  @IsInt() @Min(1) minTenure: number;
  @IsInt() @Min(1) maxTenure: number;
  @IsOptional() @IsEnum(LateFeeType) lateFeeType?: LateFeeType;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  lateFeeValue?: number;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  processingFee?: number;
}
