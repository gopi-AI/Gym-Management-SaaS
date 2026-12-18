import { EntityManager } from 'typeorm';
import Stripe from 'stripe';
import { observedPaymentIntent } from './settlement-evidence';

export function terminalReceipt(event: Stripe.Event) {
  if (event.type !== 'payment_intent.succeeded') return undefined;
  const facts = observedPaymentIntent(event.data?.object, event.account, event.livemode, 'webhook');
  if (facts.status !== 'succeeded' || !facts.organizationId || !facts.paymentId || !facts.objectId ||
      !facts.accountId || !facts.environment || facts.amount === undefined || facts.currency === undefined ||
      facts.capturedAmount === undefined) return undefined;
  return { ...facts, organizationId: facts.organizationId, paymentId: facts.paymentId, objectId: facts.objectId };
}

export async function lockSettlement(manager: EntityManager, organizationId: string, paymentId: string): Promise<void> {
  if (!manager.queryRunner?.isTransactionActive) throw new Error('Settlement serialization requires a transaction');
  await manager.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('wp04c3-settlement:' || $1::uuid::text || ':' || $2::uuid::text, 0))",
    [organizationId, paymentId],
  );
}
