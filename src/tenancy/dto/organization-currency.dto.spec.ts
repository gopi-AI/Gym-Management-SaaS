import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateOrganizationDto } from './create-organization.dto';
import { UpdateOrganizationDto } from './update-organization.dto';

/**
 * WP-04C2-P5 (P5-D2) — the organization billing currency is validated.
 *
 * Why this spec exists rather than trusting the annotation: the currency the
 * organization stores is copied onto every standalone invoice, so an
 * unvalidated `usd`/`12`/`US` becomes a persisted denomination on a financial
 * row. Before P5 both DTOs accepted any string, and the only backstop would have
 * been a database CHECK surfacing as HTTP 500 — a server-integrity status for a
 * client mistake.
 *
 * The rule is lexical only: three upper-case letters. It is deliberately NOT an
 * allowlist, so legacy/CUR-11 codes keep working; only the SHAPE is enforced.
 */
const valid = { name: 'Org', timezone: 'UTC', locale: 'en-US', currency: 'USD' };

const messagesFor = async (dto: object) => {
  const errors = await validate(dto, { whitelist: true });
  return errors.flatMap((error) => Object.values(error.constraints ?? {}));
};

describe('organization currency DTO validation (WP-04C2-P5)', () => {
  describe('CreateOrganizationDto', () => {
    it('accepts a 3-letter upper-case code', async () => {
      await expect(messagesFor(plainToInstance(CreateOrganizationDto, valid))).resolves.toEqual([]);
    });

    it('accepts legacy and non-provider codes, because this is not an allowlist', async () => {
      for (const currency of ['JPY', 'INR', 'AED', 'CHF', 'XYZ', 'ZZZ']) {
        await expect(
          messagesFor(plainToInstance(CreateOrganizationDto, { ...valid, currency })),
        ).resolves.toEqual([]);
      }
    });

    it('rejects a lower-case code', async () => {
      const messages = await messagesFor(
        plainToInstance(CreateOrganizationDto, { ...valid, currency: 'usd' }),
      );
      expect(messages).toEqual(['currency must be a 3-letter ISO-4217 code (upper case)']);
    });

    it('rejects wrong lengths, digits and empty values', async () => {
      for (const currency of ['US', 'USDX', '12', 'U1D', '', ' US']) {
        const messages = await messagesFor(
          plainToInstance(CreateOrganizationDto, { ...valid, currency }),
        );
        expect(messages.length).toBeGreaterThan(0);
      }
    });
  });

  describe('UpdateOrganizationDto', () => {
    it('accepts a valid code and accepts its total absence', async () => {
      await expect(
        messagesFor(plainToInstance(UpdateOrganizationDto, { currency: 'EUR' })),
      ).resolves.toEqual([]);
      await expect(messagesFor(plainToInstance(UpdateOrganizationDto, {}))).resolves.toEqual([]);
    });

    it('rejects an invalid code the same way create does', async () => {
      const messages = await messagesFor(
        plainToInstance(UpdateOrganizationDto, { currency: 'eur' }),
      );
      expect(messages).toEqual(['currency must be a 3-letter ISO-4217 code (upper case)']);
    });
  });
});
