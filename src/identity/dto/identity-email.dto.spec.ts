import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { LoginDto } from './login.dto';
import { LoginDto as RegisterModuleLoginDto, RegisterDto } from './register.dto';

describe('identity email DTO normalization (WP-05 / F-12b)', () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true });

  function transform<T>(
    payload: Record<string, unknown>,
    metatype: new () => T,
  ): Promise<T> {
    return pipe.transform(payload, { type: 'body', metatype }) as Promise<T>;
  }

  const register = {
    password: 'Passw0rd!',
    first_name: 'Alice',
    last_name: 'Register',
  };

  it('trims and lowercases the registration and login email before validation', async () => {
    const registered = await transform(
      { ...register, email: '  Alice.Reg@Example.COM \t' },
      RegisterDto,
    );
    expect(registered.email).toBe('alice.reg@example.com');

    const loggedIn = await transform(
      { email: '\n BOB@EXAMPLE.COM \r', password: 'Passw0rd!' },
      LoginDto,
    );
    expect(loggedIn.email).toBe('bob@example.com');

    const legacyLogin = await transform(
      { email: '  Legacy@Example.COM ', password: 'Passw0rd!' },
      RegisterModuleLoginDto,
    );
    expect(legacyLogin.email).toBe('legacy@example.com');
  });

  it('still rejects an invalid email after trimming', async () => {
    await expect(
      transform({ ...register, email: '  not-an-email  ' }, RegisterDto),
    ).rejects.toThrow(BadRequestException);
    await expect(
      transform({ email: '  not-an-email  ', password: 'Passw0rd!' }, LoginDto),
    ).rejects.toThrow(BadRequestException);
  });

  it('leaves non-string email values invalid rather than coercing them', async () => {
    await expect(
      transform({ ...register, email: 12345 }, RegisterDto),
    ).rejects.toThrow(BadRequestException);
    await expect(
      transform({ ...register, email: { toString: () => 'alice@example.com' } }, RegisterDto),
    ).rejects.toThrow(BadRequestException);
  });
});
