import { readFileSync } from 'node:fs';
import { compareSettlementEvidence } from '../src/finance/settlement-evidence';

export { compareSettlementEvidence };

function main(): number {
  let input: unknown;
  try {
    input = JSON.parse(readFileSync(0, 'utf8')) as unknown;
  } catch {
    process.stdout.write('{"status":"unverifiable","reason":"input_unreadable"}\n');
    return 2;
  }
  const result = compareSettlementEvidence(input);
  process.stdout.write(`${JSON.stringify(result)}\n`);
  return result.status === 'facts_match' ? 0 : 1;
}

if (require.main === module) process.exitCode = main();
