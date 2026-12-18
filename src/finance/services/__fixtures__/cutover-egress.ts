import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { AddressInfo } from 'node:net';
import Stripe from 'stripe';

export const cutoverAccount = 'acct_cutover_fixture';
export const cutoverKeys = { old: 'sk_test_cutover_old', next: 'sk_test_cutover_next' } as const;
export type SyntheticIntent = Pick<Stripe.PaymentIntent,
  'id' | 'status' | 'amount' | 'amount_received' | 'livemode' | 'currency' | 'metadata'>;
type Cohort = keyof typeof cutoverKeys;

export function latch() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}

/** A loopback-only egress boundary. Denied credentials never invoke the synthetic provider. */
export async function startCutoverEgress() {
  let admitted: Cohort | undefined;
  let paused: ReturnType<typeof latch> | undefined;
  const entered = latch();
  const denied: { cohort: string; status: number }[] = [];
  const forwarded: { cohort: Cohort; key: string; body: URLSearchParams; object: SyntheticIntent }[] = [];
  const server = createServer(async (request, response) => {
    const caller = (Object.keys(cutoverKeys) as Cohort[]).find(key =>
      request.headers.authorization === 'Bearer ' + cutoverKeys[key]);
    const key = request.headers['idempotency-key'];
    if (!caller || admitted !== caller || request.method !== 'POST' ||
        request.url !== '/v1/payment_intents' || typeof key !== 'string') {
      denied.push({ cohort: caller ?? 'unknown', status: 403 });
      response.writeHead(403, { 'content-type': 'application/json' }).end('{"error":{"message":"Cutover egress denied"}}');
      return;
    }

    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    // Check again after body receipt so a delayed body cannot cross a revoked boundary.
    if (admitted !== caller) {
      denied.push({ cohort: caller, status: 403 });
      response.writeHead(403).end();
      return;
    }
    const body = new URLSearchParams(Buffer.concat(chunks).toString());
    const amount = Number(body.get('amount'));
    const currency = body.get('currency');
    const organizationId = body.get('metadata[organizationId]');
    const paymentId = body.get('metadata[paymentId]');
    if (!currency || !organizationId || !paymentId || !Number.isSafeInteger(amount) || amount <= 0) {
      response.writeHead(400).end();
      return;
    }
    const object: SyntheticIntent = {
      id: 'pi_' + randomUUID().replace(/-/g, ''), status: caller === 'old' ? 'processing' : 'succeeded',
      amount, amount_received: caller === 'old' ? 0 : amount, livemode: false, currency,
      metadata: { organizationId, paymentId },
    };
    forwarded.push({ cohort: caller, key, body, object });
    if (paused) {
      entered.release();
      await paused.wait;
    }
    response.writeHead(200, {
      'content-type': 'application/json', 'stripe-account': cutoverAccount, 'request-id': 'req_cutover',
    }).end(JSON.stringify(object));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const transport = Stripe.createNodeHttpClient();
  const client: Stripe.HttpClient = {
    getClientName: () => 'synthetic-loopback-egress',
    makeRequest: (_host, _port, path, method, headers, body, _protocol, timeout) =>
      transport.makeRequest('127.0.0.1', String(port), path, method, headers, body, 'http', Math.min(timeout, 15000)),
  };
  return {
    client, forwarded, denied,
    setAdmission: (cohort?: Cohort) => { admitted = cohort; },
    pauseNextResponse: () => {
      paused = latch();
      return {
        entered: entered.wait,
        release: () => { paused?.release(); paused = undefined; },
      };
    },
    probe: (cohort: Cohort) => fetch('http://127.0.0.1:' + port + '/v1/payment_intents', {
      method: 'POST', headers: { Authorization: 'Bearer ' + cutoverKeys[cohort], 'Idempotency-Key': 'stale-probe' },
      body: 'amount=1234&currency=eur',
    }).then(async result => { await result.arrayBuffer(); return result.status; }),
    stop: async () => {
      paused?.release();
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    },
  };
}
