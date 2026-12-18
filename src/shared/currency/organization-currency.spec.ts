import { BadRequestException, ConflictException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  assertKnownCurrencyCompatible,
  assertOrganizationCurrencyChangeAllowed,
  isKnownCurrencyIncompatible,
  lockOrganizationBillingCurrencyForChange,
  lockOrganizationBillingCurrencyForWrite,
  organizationHasApplicableFinancialHistory,
  ORGANIZATION_CURRENCY_FROZEN_MESSAGE,
} from './organization-currency';

/** Minimal EntityManager double: only `query` is used by the helper. */
function managerWith(query: jest.Mock): EntityManager {
  return { query } as unknown as EntityManager;
}

describe('organization-currency coordination helper (WP-04C2-P3)', () => {
  describe('lockOrganizationBillingCurrencyForWrite', () => {
    it('issues FOR SHARE and returns the organization currency', async () => {
      const query = jest.fn().mockResolvedValue([{ currency: 'USD' }]);
      await expect(lockOrganizationBillingCurrencyForWrite(managerWith(query), 'org-1')).resolves.toBe('USD');
      expect(query.mock.calls[0][0]).toContain('FOR SHARE');
      expect(query.mock.calls[0][1]).toEqual(['org-1']);
    });

    it('returns null when the row is absent or the currency is null', async () => {
      await expect(lockOrganizationBillingCurrencyForWrite(managerWith(jest.fn().mockResolvedValue([])), 'o')).resolves.toBeNull();
      await expect(lockOrganizationBillingCurrencyForWrite(managerWith(jest.fn().mockResolvedValue([{ currency: null }])), 'o')).resolves.toBeNull();
    });

    it('is a no-op (null) when the manager has no query (unit-mock context)', async () => {
      await expect(lockOrganizationBillingCurrencyForWrite({} as EntityManager, 'o')).resolves.toBeNull();
    });
  });

  describe('lockOrganizationBillingCurrencyForChange', () => {
    it('issues FOR UPDATE and returns the current currency', async () => {
      const query = jest.fn().mockResolvedValue([{ currency: 'EUR' }]);
      await expect(lockOrganizationBillingCurrencyForChange(managerWith(query), 'org-1')).resolves.toBe('EUR');
      expect(query.mock.calls[0][0]).toContain('FOR UPDATE');
    });
  });

  describe('organizationHasApplicableFinancialHistory', () => {
    it('reads the union predicate across invoice / PT / inventory tables', async () => {
      const query = jest.fn().mockResolvedValue([{ exists: true }]);
      await expect(organizationHasApplicableFinancialHistory(managerWith(query), 'org-1')).resolves.toBe(true);
      const sql = query.mock.calls[0][0] as string;
      expect(sql).toContain('FINANCE_INVOICES');
      expect(sql).toContain('PT_PACKAGES');
      expect(sql).toContain('INVENTORY_PURCHASE_ORDERS');
      expect(sql).toContain('INVENTORY_LOTS');
      expect(sql).toContain('INVENTORY_TRANSACTIONS');
      expect(sql).toContain('unit_cost IS NOT NULL');
    });

    it('is false when the manager has no query', async () => {
      await expect(organizationHasApplicableFinancialHistory({} as EntityManager, 'org-1')).resolves.toBe(false);
    });
  });

  describe('assertOrganizationCurrencyChangeAllowed', () => {
    it('allows a no-op same-currency submission without touching history', async () => {
      const query = jest.fn();
      await expect(
        assertOrganizationCurrencyChangeAllowed(managerWith(query), 'o', 'USD', 'USD'),
      ).resolves.toBeUndefined();
      expect(query).not.toHaveBeenCalled();
    });

    it('allows a change when there is no applicable history', async () => {
      const query = jest.fn().mockResolvedValue([{ exists: false }]);
      await expect(
        assertOrganizationCurrencyChangeAllowed(managerWith(query), 'o', 'USD', 'EUR'),
      ).resolves.toBeUndefined();
    });

    it('refuses a change once applicable history exists (ConflictException)', async () => {
      const query = jest.fn().mockResolvedValue([{ exists: true }]);
      await expect(
        assertOrganizationCurrencyChangeAllowed(managerWith(query), 'o', 'USD', 'EUR'),
      ).rejects.toThrow(ConflictException);
      await expect(
        assertOrganizationCurrencyChangeAllowed(managerWith(jest.fn().mockResolvedValue([{ exists: true }])), 'o', 'USD', 'EUR'),
      ).rejects.toThrow(ORGANIZATION_CURRENCY_FROZEN_MESSAGE);
    });

    it('treats a missing requested currency as a no-op', async () => {
      const query = jest.fn();
      await expect(
        assertOrganizationCurrencyChangeAllowed(managerWith(query), 'o', 'USD', undefined),
      ).resolves.toBeUndefined();
      expect(query).not.toHaveBeenCalled();
    });
  });

  describe('currency compatibility', () => {
    it('is incompatible only when both codes are known and differ', () => {
      expect(isKnownCurrencyIncompatible('USD', 'EUR')).toBe(true);
      expect(isKnownCurrencyIncompatible('USD', 'USD')).toBe(false);
      expect(isKnownCurrencyIncompatible(null, 'USD')).toBe(false);
      expect(isKnownCurrencyIncompatible('USD', null)).toBe(false);
      expect(isKnownCurrencyIncompatible(undefined, undefined)).toBe(false);
    });

    it('refuses known-incompatible financial activity and permits unknown', () => {
      expect(() => assertKnownCurrencyCompatible('USD', 'EUR')).toThrow(BadRequestException);
      expect(() => assertKnownCurrencyCompatible('USD', 'USD')).not.toThrow();
      expect(() => assertKnownCurrencyCompatible(null, 'USD')).not.toThrow();
      expect(() => assertKnownCurrencyCompatible('USD', null)).not.toThrow();
    });
  });
});
