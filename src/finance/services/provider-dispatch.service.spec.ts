import { ConfigService } from '@nestjs/config';
import { generateKeyPairSync, sign } from 'node:crypto';
import { DataSource } from 'typeorm';
import { Payment } from '../entities/payment.entity';
import { AdmissionReceipt, ProviderRestoreAdmissionService, RecoveryAuthority } from './provider-restore-admission.service';
import { ProviderDispatchService } from './provider-dispatch.service';

describe('dispatch preconditions', () => {
  it('requires a validated namespace and a usable client before any intent', async () => {
    const transaction = jest.fn();
    const charge = jest.fn();
    const gateway = { isConfigured: true, charge, attempt: charge, refund: charge };
    const dispatcher = new ProviderDispatchService(
      { transaction } as unknown as DataSource, new ConfigService({ STRIPE_ENVIRONMENT: 'test' }), gateway,
    );
    const settle = jest.fn();
    await expect(dispatcher.dispatch({ payment: {} as Payment, currency: 'USD' }, settle)).resolves.toBeUndefined();
    expect(charge).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
    expect(settle).not.toHaveBeenCalled();
  });

  it('does not invoke the gateway when the intent transaction rejects', async () => {
    const transaction = jest.fn().mockRejectedValue(new Error('unconfirmed intent'));
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const issuedAt = Date.now();
    const claim: AdmissionReceipt = {
      version: 1, id: 'receipt', purpose: 'provider-dispatch', issuer: 'fixture', audience: 'dispatch',
      deployment: 'deployment', database: 'database', writer: 'writer', issuedAt, expiresAt: issuedAt + 60_000,
      accountId: 'acct_fixture', environment: 'test', epoch: 1,
    };
    const authority: RecoveryAuthority = {
      issuer: claim.issuer, audience: claim.audience, deployment: claim.deployment, writer: claim.writer,
      admissionKey: publicKey, recoveryKey: publicKey,
      obtain: async () => ({ claim, signature: sign(null, Buffer.from(JSON.stringify(claim)), privateKey).toString('base64url') }),
      isCurrent: async () => true, isBound: async () => false, register: async () => false,
      proof: async () => undefined, confirms: async () => false,
    };
    const charge = jest.fn();
    const dispatcher = new ProviderDispatchService(
      { transaction } as unknown as DataSource,
      new ConfigService({ STRIPE_ENVIRONMENT: 'test', STRIPE_ACCOUNT_ID: 'acct_fixture' }),
      { isConfigured: true, charge, attempt: charge, refund: charge },
      ProviderRestoreAdmissionService.forAuthority(authority),
    );
    const settle = jest.fn();
    await expect(dispatcher.dispatch({ payment: {} as Payment, currency: 'USD' }, settle)).rejects.toThrow('unconfirmed intent');
    expect(charge).not.toHaveBeenCalled();
    expect(settle).not.toHaveBeenCalled();
  });
});
