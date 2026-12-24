import { Transform } from 'class-transformer';
import { IsEmail, IsString } from 'class-validator';
import { trimIdentityEmailInput } from '../identity-email';

export class LoginDto {
  @Transform(({ value }) => trimIdentityEmailInput(value))
  @IsEmail()
  email!: string;

  @IsString()
  password!: string;
}