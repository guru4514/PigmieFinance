import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateOrganizationDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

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
  @IsEmail()
  @MaxLength(255)
  contactEmail?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(30)
  contactPhone?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  address?: string;
}
