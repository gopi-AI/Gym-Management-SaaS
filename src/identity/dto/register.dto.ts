import { Transform } from 'class-transformer';
import { IsEmail, IsString, MinLength, IsOptional, Matches } from 'class-validator';
import { normalizeIdentityEmailInput } from '../identity-email';

export class RegisterDto {
  @Transform(({ value }) => normalizeIdentityEmailInput(value))
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  first_name!: string;

  @IsString()
  last_name!: string;

  @IsString()
  @IsOptional()
  phone?: string;
}

export class LoginDto {
  @Transform(({ value }) => normalizeIdentityEmailInput(value))
  @IsEmail()
  email!: string;

  @IsString()
  password!: string;
}

export class RefreshTokenDto {
  @IsString()
  refreshToken!: string;
}