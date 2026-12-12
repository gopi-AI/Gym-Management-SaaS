import { Injectable } from '@nestjs/common';
import { KeyObject, verify } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import type { ProviderNamespace } from '../provider-identity';

interface AuthorityClaim {
  readonly version: 1;
  readonly issuer: string;
  readonly audience: string;
  readonly id: string;
  readonly deployment: string;
  readonly database: string;
  readonly writer: string;
  readonly issuedAt: number;
  readonly expiresAt: number;
}

export interface AdmissionReceipt extends AuthorityClaim, ProviderNamespace {
  readonly purpose: 'provider-dispatch';
  readonly epoch: number;
}

export interface RegisteredAttempt {
  readonly deployment: string;
  readonly database: string;
  readonly writer: string;
  readonly organizationId: string;
  readonly paymentId: string;
  readonly operationId: string;
  readonly attemptId: string;
  readonly generation: number;
}

export interface RecoveryProof extends AuthorityClaim, RegisteredAttempt {
  readonly purpose: 'provider-intent-recovery';
  readonly method: 'relinquished' | 'fenced';
}

export interface SignedClaim<T> {
  readonly claim: T;
  readonly signature: string;
}

export interface RecoveryAuthority {
  readonly issuer: string;
  readonly audience: string;
  readonly deployment: string;
  readonly writer: string;
  readonly admissionKey: KeyObject;
  readonly recoveryKey: KeyObject;
  obtain(namespace: ProviderNamespace): Promise<SignedClaim<AdmissionReceipt> | undefined>;
  isCurrent(receipt: AdmissionReceipt): Promise<boolean>;
  /** The independently authenticated connector checks this live transaction's connection. */
  isBound(manager: EntityManager, deployment: string, database: string): Promise<boolean>;
  /** Registration must be durably acknowledged outside the application database. */
  register(attempt: RegisteredAttempt): Promise<boolean>;
  proof(attempt: Omit<RegisteredAttempt, 'writer' | 'deployment' | 'database'>):
    Promise<SignedClaim<RecoveryProof> | undefined>;
  confirms(proof: RecoveryProof): Promise<boolean>;
}

export interface RecoveryObservation {
  readonly database: string;
  readonly organizationId: string;
  readonly paymentId: string;
  readonly operationId: string;
  readonly generation: number;
  readonly kind: 'stranded_intent' | 'committed_ambiguity' | 'blocked_prepared';
}

export type ProviderHealthSignal = Partial<Omit<RecoveryObservation, 'kind'>> & {
  readonly code: 'admission_refused' | 'authority_unavailable' | 'fencing_unverified' | 'delivery_failed';
};

export const PROVIDER_INCIDENT_INTAKE = Symbol('PROVIDER_INCIDENT_INTAKE');

export interface ProviderIncidentIntake {
  identify(manager: EntityManager): Promise<string | undefined>;
  /** Resolve only after durably staging the observation. Throw if staging fails. A failed delivery remains queued. */
  observe(observation: RecoveryObservation): Promise<'acknowledged' | 'deferred' | 'failed'>;
  retryPending(database: string, limit: number): Promise<RecoveryObservation[]>;
  health(signal: ProviderHealthSignal): Promise<void>;
}

@Injectable()
export class ProviderRestoreAdmissionService {
  private authority?: RecoveryAuthority;

  /** Explicit injection from the connector composition root. Default wiring has no authority. */
  static forAuthority(authority: RecoveryAuthority): ProviderRestoreAdmissionService {
    const service = new ProviderRestoreAdmissionService();
    service.authority = authority;
    return service;
  }

  async acquire(namespace: ProviderNamespace): Promise<SignedClaim<AdmissionReceipt> | undefined> {
    try {
      const signed = await this.authority?.obtain(namespace);
      if (signed && await this.admitted(signed, namespace)) return signed;
    } catch {
      return undefined;
    }
    return undefined;
  }

  async admitted(
    signed: SignedClaim<AdmissionReceipt>, namespace: ProviderNamespace, manager?: EntityManager,
  ): Promise<boolean> {
    const authority = this.authority;
    const receipt = signed.claim;
    try {
      return !!authority && this.authenticated(signed, authority.admissionKey, 60_000) &&
        receipt.purpose === 'provider-dispatch' && receipt.writer === authority.writer &&
        receipt.accountId === namespace.accountId && receipt.environment === namespace.environment &&
        Number.isSafeInteger(receipt.epoch) && receipt.epoch >= 0 &&
        (!manager || await this.bound(receipt, manager)) &&
        await authority.isCurrent(receipt) &&
        this.authenticated(signed, authority.admissionKey, 60_000);
    } catch {
      return false;
    }
  }

  /** Check the destination before appending evidence, including stale-holder observations. */
  async bound(receipt: AdmissionReceipt, manager: EntityManager): Promise<boolean> {
    try {
      return await this.authority?.isBound(manager, receipt.deployment, receipt.database) === true;
    } catch {
      return false;
    }
  }

  async register(receipt: AdmissionReceipt, attempt: Omit<RegisteredAttempt, 'writer' | 'deployment' | 'database'>) {
    try {
      return await this.authority?.register({
        ...attempt, writer: receipt.writer, database: receipt.database, deployment: receipt.deployment,
      }) === true;
    } catch {
      return false;
    }
  }

  async verifyRecovery(
    manager: EntityManager, attempt: Omit<RegisteredAttempt, 'writer' | 'deployment' | 'database'>,
    stagedDatabase?: string,
  ): Promise<boolean> {
    const authority = this.authority;
    if (!authority) return false;
    try {
      const signed = await authority.proof(attempt);
      if (!signed || !this.authenticated(signed, authority.recoveryKey, 300_000)) return false;
      const proof = signed.claim;
      return proof.purpose === 'provider-intent-recovery' &&
        (proof.method === 'relinquished' || proof.method === 'fenced') &&
        proof.organizationId === attempt.organizationId && proof.paymentId === attempt.paymentId &&
        proof.operationId === attempt.operationId && proof.attemptId === attempt.attemptId &&
        proof.generation === attempt.generation &&
        (stagedDatabase === undefined || proof.database === stagedDatabase) &&
        await authority.isBound(manager, proof.deployment, proof.database) &&
        await authority.confirms(proof) &&
        this.authenticated(signed, authority.recoveryKey, 300_000);
    } catch {
      return false;
    }
  }

  private authenticated<T extends AuthorityClaim>(signed: SignedClaim<T>, key: KeyObject, lifetime: number): boolean {
    const claim = signed.claim;
    const now = Date.now();
    return claim.version === 1 && claim.issuer === this.authority?.issuer &&
      claim.audience === this.authority?.audience && claim.deployment === this.authority?.deployment &&
      [claim.id, claim.database, claim.writer].every(value => typeof value === 'string' && value.length > 0) &&
      Number.isSafeInteger(claim.issuedAt) && Number.isSafeInteger(claim.expiresAt) &&
      claim.issuedAt <= now && claim.expiresAt > now && claim.expiresAt - claim.issuedAt <= lifetime &&
      verify(null, Buffer.from(JSON.stringify(claim)), key, Buffer.from(signed.signature, 'base64url'));
  }
}
