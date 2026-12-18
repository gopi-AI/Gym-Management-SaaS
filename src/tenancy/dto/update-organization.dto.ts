import { IsString, IsOptional, IsBoolean, Matches } from 'class-validator';

/**
 * WP-04C2-P5 (P5-D2) — see `create-organization.dto.ts` for why the billing
 * currency is validated here: a currency change is the one write that can
 * re-denominate an organization, and it used to accept any string.
 *
 * Same lexical rule, same 400 surface, same deliberate absence of an allowlist.
 */
const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;
const CURRENCY_CODE_MESSAGE = 'currency must be a 3-letter ISO-4217 code (upper case)';

export class UpdateOrganizationDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  timezone?: string;

  @IsString()
  @IsOptional()
  locale?: string;

  @IsString()
  @IsOptional()
  @Matches(CURRENCY_CODE_PATTERN, { message: CURRENCY_CODE_MESSAGE })
  currency?: string;

  @IsBoolean()
  @IsOptional()
  is_active?: boolean;
}
