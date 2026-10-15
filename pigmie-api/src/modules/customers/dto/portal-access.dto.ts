import { IsEmail } from 'class-validator';

export class PortalAccessDto {
  @IsEmail() email: string;
}
