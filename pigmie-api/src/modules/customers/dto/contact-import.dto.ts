import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  Equals,
  IsArray,
  IsInt,
  IsObject,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class ContactImportRowDto {
  @IsInt() @Min(1) @Max(1000000) row: number;
  @IsObject() values: Record<string, unknown>;
}
export class PreviewContactImportDto {
  @IsUUID() expectedOrganizationId: string;
  @IsUUID() expectedActorId: string;
  @Equals('contacts') kind: 'contacts';
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ContactImportRowDto)
  rows: ContactImportRowDto[];
}
export class CommitContactImportDto extends PreviewContactImportDto {
  @IsString() @Matches(/^[a-f0-9]{64}$/) fingerprint: string;
}
