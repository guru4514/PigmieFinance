import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateOrganizationDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  organizationName: string;

  @IsOptional()
  @Transform(trimString)
  @IsIn(['organization', 'individual'])
  operatorType?: 'organization' | 'individual';

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Length(3, 3)
  currency?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  timezone?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(30)
  contactPhone?: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  adminFullName: string;

  @Transform(trimString)
  @IsEmail()
  @MaxLength(255)
  adminEmail: string;
}
