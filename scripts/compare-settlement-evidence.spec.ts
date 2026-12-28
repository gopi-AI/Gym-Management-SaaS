import { spawnSync } from 'node:child_process';
import { compareSettlementEvidence } from './compare-settlement-evidence';

const organizationId = 'aaaaaaaa-0000-4000-8000-000000000001';
const paymentId = 'aaaaaaaa-0000-4000-8000-000000000002';
const alternativeId = 'bbbbbbbb-0000-4000-8000-000000000003';
const objectId = 'pi_Synthetic';
const local = { organizationId, paymentId, objectId, amount: '10.03', currency: 'INR' };
const request = { organizationId, paymentId, amount: 1003, currency: 'inr',
  accountId: 'acct_synthetic', environment: 'test' };
const observation = { ...request, objectId, capturedAmount: 1003, status: 'succeeded' };

describe('offline settlement evidence comparison', () => {
  it('matches attributable success facts against the exact immutable amount and frozen request', () => {
    const input = { local, request, observation };
    expect(compareSettlementEvidence(input)).toEqual({ status: 'facts_match' });
    expect(compareSettlementEvidence(input)).toEqual({ status: 'facts_match' });
  });

  it.each([
    ['organizationId', alternativeId], ['paymentId', alternativeId], ['objectId', 'pi_Other'],
    ['accountId', 'acct_other'], ['environment', 'live'], ['amount', 1004],
    ['currency', 'usd'], ['capturedAmount', 1002], ['capturedAmount', 0], ['capturedAmount', 1004],
  ])('reports a different %s as a mismatch', (field, value) => {
    expect(compareSettlementEvidence({ local, request, observation: { ...observation, [field]: value } }))
      .toEqual({ status: 'mismatch', fields: [field] });
  });

  it.each([
    ['amount', '1003'], ['capturedAmount', undefined], ['capturedAmount', 1003.5],
    ['capturedAmount', Number.MAX_SAFE_INTEGER + 1], ['currency', undefined],
    ['accountId', undefined], ['environment', undefined], ['objectId', undefined],
  ])('refuses incomplete or invalid observed %s', (field, value) => {
    expect(compareSettlementEvidence({ local, request, observation: { ...observation, [field]: value } }))
      .toEqual({ status: 'unverifiable', reason: 'observation_incomplete' });
  });

  it.each(['processing', 'requires_action', 'requires_capture', 'canceled', undefined])(
    'leaves %s without a success finding', (status) => {
      expect(compareSettlementEvidence({ local, request, observation: { ...observation, status } }))
        .toEqual({ status: 'unverifiable', reason: 'success_evidence_absent' });
    },
  );

  it.each([
    [{ ...local, currency: null }, request, 'local_reference_incomplete'],
    [{ ...local, objectId: undefined }, request, 'local_reference_incomplete'],
    [{ ...local, currency: 'JPY' }, request, 'local_money_unverifiable'],
    [{ ...local, amount: '10.031' }, request, 'local_money_unverifiable'],
    [local, { ...request, amount: 1004 }, 'frozen_request_inconsistent'],
    [local, { ...request, currency: 'usd' }, 'frozen_request_inconsistent'],
    [local, { ...request, organizationId: alternativeId }, 'frozen_request_inconsistent'],
  ])('refuses an incomplete or inconsistent local reference', (localFacts, frozen, reason) => {
    expect(compareSettlementEvidence({ local: localFacts, request: frozen, observation }))
      .toEqual({ status: 'unverifiable', reason });
  });

  it.each([
    [JSON.stringify({ local, request, observation }), 0, { status: 'facts_match' }],
    [JSON.stringify({ local, request, observation: { ...observation, accountId: 'acct_private' } }),
      1, { status: 'mismatch', fields: ['accountId'] }],
    ['{ synthetic malformed input', 2, { status: 'unverifiable', reason: 'input_unreadable' }],
  ])('reports only the disposition and exits with the expected status through the CLI', (input, exit, output) => {
    const run = spawnSync(process.execPath, ['-r', 'ts-node/register/transpile-only',
      'scripts/compare-settlement-evidence.ts'], { input, encoding: 'utf8' });
    expect(run.error).toBeUndefined();
    expect(run.status).toBe(exit);
    expect(run.stderr).toBe('');
    expect(run.stdout).toBe(`${JSON.stringify(output)}\n`);
  });
});
