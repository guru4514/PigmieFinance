import {
  IsNumber,
  IsPositive,
  IsInt,
  Min,
  Max,
  IsUUID,
  IsOptional,
  IsString,
  Matches,
  IsDateString,
} from 'class-validator';

export class LoanApplicationInputDto {
  @IsUUID() customerId: string;
  @IsUUID() loanProductId: string;
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(9999999999.99)
  principalAmount: number;
  @IsInt() @Min(1) @Max(10000) tenure: number;
}

export class CreateLoanDto extends LoanApplicationInputDto {
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @Matches(/^[a-f0-9]{64}$/) previewFingerprint?: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  estimatedStartDate?: string;
}

export class PreviewLoanDto extends LoanApplicationInputDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  estimatedStartDate: string;
}
