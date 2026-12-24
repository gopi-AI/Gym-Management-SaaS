import { Transform } from 'class-transformer';
import { IsEmail, IsString } from 'class-validator';
import { normalizeIdentityEmailInput } from '../identity-email';

export class LoginDto {
  @Transform(({ value }) => normalizeIdentityEmailInput(value))
  @IsEmail()
  email!: string;

  @IsString()
  password!: string;
}