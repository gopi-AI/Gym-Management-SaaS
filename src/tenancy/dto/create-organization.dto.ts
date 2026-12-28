import { IsString, IsOptional, IsBoolean, Matches } from 'class-validator';

/**
 * WP-04C2-P5 (P5-D2) — the organization's billing currency is the AUTHORITATIVE
 * currency (S1) and everything downstream inherits it: a standalone invoice, a
 * membership plan's currency in the default flow, and the organization's own
 * reporting context. It was previously accepted as any string, so `usd`, `12` or
 * `US` could be persisted and then copied onto financial rows.
 *
 * The rule is lexical only — exactly three upper-case letters. It is deliberately
 * NOT an allowlist: P4's seven provider-supported currencies are a provider
 * capability set, not an internal currency list, and CUR-11's legacy codes must
 * keep working.
 *
 * The failure surface is the existing one: `class-validator` rejects the DTO and
 * the global `ValidationPipe` (`src/main.ts`) answers HTTP 400, so this is a
 * client-attributable error rather than a database 23514 surfaced as a 500.
 */
const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;
const CURRENCY_CODE_MESSAGE = 'currency must be a 3-letter ISO-4217 code (upper case)';

export class CreateOrganizationDto {
  @IsString()
  name!: string;

  @IsString()
  timezone!: string;

  @IsString()
  locale!: string;

  @IsString()
  @Matches(CURRENCY_CODE_PATTERN, { message: CURRENCY_CODE_MESSAGE })
  currency!: string;

  @IsBoolean()
  @IsOptional()
  is_active?: boolean;
}
