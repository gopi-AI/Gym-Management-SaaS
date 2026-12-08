# WP-04C2-P4-V1 — Evidence hygiene and final acceptance

**Checkpoint 3 (post-implementation acceptance).** Date 2026-12-08. Campaign
worktree `/home/cyberbeast/Projects/gym-saas-campaign-20261201`, branch
`integration/continuation-20261201`.

This package does **not** re-open the WP-04C2-P4 implementation and does **not**
re-run the accepted verification campaign. It (1) verifies the checkpoint and the
preserved invariants, (2) corrects the single remaining mandatory gate — the root
lint failure caused by six archived `.ts` snapshots in another evidence package —
and (3) reconciles seven evidence qualifications the owner raised, running only
the verification that was actually missing.

**Changed paths:** documentation and evidence only. No application source, test,
migration, dependency manifest, lockfile, contract, permission, HTTP gate
definition or configuration was modified. `git diff --stat ece78369 671dad99`
and `git diff --stat 671dad99 HEAD` both contain **zero** non-`docs/` paths
(`raw/dependency-and-manifest-preservation.txt`).

**Not run in this package, deliberately:** the 1877 hermetic suite, the 491-test
gated PostgreSQL inventory, the compiled 147-check HTTP gate, the behavioural
mutation campaign, migration replay on a fresh cluster, typecheck and the builds.
Those results are carried forward from
`docs/evidence/wp04c2p4-20261208/` against the identical source identity and are
graded `PRIOR RUN — not re-executed` (see §G), never upgraded to a fresh PASS.

**Run in this package (measured):** checkpoint and invariant verification, the
complete root lint command before and after the correction, the 34 P3 service-level
acceptance cases against the P4 candidate, a 4-case diagnostic of the local-refusal
lifecycle, and a re-execution of the 97 hermetic P4-authored tests.

---

## A. Owner disposition recorded

| Item | Disposition |
| --- | --- |
| WP-04C2-P4 implementation | **accepted as a local candidate**; not rolled back, not reworked |
| Provider currency selection and exact amount conversion (application layer) | **accepted within the demonstrated boundaries** |
| Formal P4 closure | **withheld** pending (a) the root lint gate and (b) reconciliation of the named evidence qualifications — both addressed here |
| O-1 evidence hygiene correction | **authorized**: six P3-V2 `.ts` snapshots renamed to `.ts.txt`, bytes preserved |
| P4-OBS-1 (zero-value gateway operation refused) | **approved**; zero-value invoices and manual workflows preserved; no false settlement |
| P4-OBS-2 (historical unknown currency refused) | **approved**; no currency substitution, no automatic cancel/settle/relabel |
| Provider refund fail-closed | **accepted** within the demonstrated no-production-caller scope |
| D-1, D-2, D-3 | retained as **explicit unresolved capability/deployment prerequisites** |
| Gateway expansion, P5, WP-04C3, WP-04C1A/B, WP-04E, WP-04F1, WP-05 | **not started, not authorized** |

---

## B. Starting checkpoint (MEASURED before any change)

| Item | Expected | Measured | Result |
| --- | --- | --- | --- |
| Branch | `integration/continuation-20261201` | `integration/continuation-20261201` | exact |
| HEAD | `671dad99…` | `671dad9999f1ccb665c098556fa59a01ddfa8b7d` | exact |
| HEAD tree | `71bb1341…` | `71bb1341162e738dd5fb30e35d8d8574d2d8d411` | exact |
| P3 checkpoint | `b5a09bec` | `b5a09bec512dc35b32e0b6bffa2e5536d6add5e2` (tree `17f211afff40707ff918a3506705a81cb7872e01`) | exact, ancestor |
| P4 policy/design checkpoint | `5c73f587` | `5c73f58752605bcd73e655f1cd2aec3a53bf2da9` (tree `2c5866b1649c24e4bab56f6a632d2f7f3cabd52d`) | exact, ancestor |
| P4 implementation checkpoint | `ece78369` | `ece783699efbc6f037af1a7d9ca84bafc035700b` (tree `e1d43c69601468d588bb7f3e80f27c161617056f`) | exact, ancestor |
| P4 verification checkpoint | `44f58702` | `44f5870256a5c2a018eb8cc8b9bc7902d5cd82df` (tree `3acec15dd6ce015de84ef7e413ba6082606422c2`) | exact, ancestor |
| P4 preservation checkpoint | `671dad99` | `671dad9999f1ccb665c098556fa59a01ddfa8b7d` (tree `71bb1341162e738dd5fb30e35d8d8574d2d8d411`) | exact |
| Source subtree | `1dd331a8` | `git rev-parse HEAD:src` → `1dd331a8fe592fcfaeffb38965caa0331e1b0799` | exact, identical at `ece78369`, `44f58702`, `671dad99` |
| Campaign worktree | clean | `git status --porcelain -uall` → 0 entries, 0 staged | clean |
| Accepted migrations | 62 identities + hashes | 62 files; per-hash diff vs `wp04c2p4/raw/migration-hashes-after.txt` empty | exact |
| HTTP gate definitions | 147, byte-for-byte, in order | `--list-checks` → 147 lines, sha256 `aea98abf…f7255`, diff empty, 147 unique ids, 0 duplicates | exact |
| `decimal.js` | exact `10.6.0` | `package.json` `"10.6.0"`; installed `10.6.0`; lockfile `10.6.0` | exact |
| Manifests / lockfile / contracts / permissions / configuration | unchanged | `package.json`, `package-lock.json`, `.eslintrc.js`, `jest.config.js`, `tsconfig*.json`, `docker-compose.yml`, `packages`, `apps`, `src`, `scripts` all blob-identical | unchanged |
| Protected-worktree fingerprint (5 worktrees, committed recorder) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` | recorder re-run before any change → same digest | exact |

No unexpected discrepancy. No stop condition at the checkpoint.

---

## C. O-1 — root lint failure reproduced, scoped and corrected

### C.1 Reproduction (MEASURED)

Complete root lint command, `npm run lint` = `eslint . --ext .ts`, executed
unmodified in the campaign worktree:

```
✖ 6 problems (6 errors, 0 warnings)
EXIT=1
```

Raw: `raw/lint-before.txt`. All six errors are `Parsing error: The keyword
'import' is reserved` at `1:1`, and all six are under
`docs/evidence/wp04c2p3v2-20261208/raw/`:

`c-C3-pristine.ts`, `c-C4-pristine.ts`, `c-C5-pristine.ts`, `c-C6-pristine.ts`,
`c2-C3-pristine.ts`, `c2-C4-pristine.ts`.

`npx eslint src` → **EXIT 0, no output** (`raw/lint-src-before.txt`). No
application-source lint failure exists, and no unrelated lint failure was found.

### C.2 Provenance and cause (MEASURED, configuration NOT modified)

`raw/lint-config-inspection.txt` records the whole relevant configuration:

- `package.json` `"lint": "eslint . --ext .ts"` — the scope is the repository
  root, not `src/`.
- `.eslintrc.js` blob `f6c72db4…` (unchanged; no `.eslintignore` exists) applies
  the TypeScript parser only to `files: ['src/**/*.ts','packages/**/*.ts',
  'scripts/**/*.ts']`.
- Everything else — including `docs/**` — is parsed by ESLint's default parser,
  so an archived TypeScript snapshot that begins with an `import` statement is a
  hard parse error, not a style finding.

The six artifacts were committed by the **P3-V2** evidence package
(`b1adbb89`), predate P4, and are unmodified by P4. The failure is therefore an
**evidence-artifact** defect, not an application-source defect, and the gate was
already red at the P4 starting checkpoint — exactly as P4 §U.1 disclosed.

### C.3 Correction applied (renames only)

Each artifact was renamed with `git mv` from `…-pristine.ts` to
`…-pristine.ts.txt`. `--ext .ts` matches on the file extension, and `x.ts.txt`
has extension `.txt`, so the artifacts leave the executable-TypeScript lint scope
without any change to ESLint configuration, ignore patterns, rule severity,
parser assignment or assertions. **No file was deleted and no ESLint
configuration was touched** (`src`, `packages`, `scripts`, `package.json`,
`.eslintrc.js`, `jest.config.js` blobs all unchanged).

Preservation, per artifact (`raw/path-mapping.txt`):

| Old path (dir prefix `docs/evidence/wp04c2p3v2-20261208/raw/`) | sha256 | git blob | bytes | New path |
| --- | --- | --- | --- | --- |
| `c-C3-pristine.ts` | `7774a232…c1e9` | `9f3dbade…a883` | 4804 | `c-C3-pristine.ts.txt` |
| `c-C4-pristine.ts` | `b6897fab…b06e` | `e94f0462…3d80` | 19334 | `c-C4-pristine.ts.txt` |
| `c-C5-pristine.ts` | `b851a91a…82a4` | `77ad9bb0…1f30` | 7414 | `c-C5-pristine.ts.txt` |
| `c-C6-pristine.ts` | `7774a232…c1e9` | `9f3dbade…a883` | 4804 | `c-C6-pristine.ts.txt` |
| `c2-C3-pristine.ts` | `7774a232…c1e9` | `9f3dbade…a883` | 4804 | `c2-C3-pristine.ts.txt` |
| `c2-C4-pristine.ts` | `b6897fab…b06e` | `e94f0462…3d80` | 19334 | `c2-C4-pristine.ts.txt` |

Measured after the rename: every SHA-256 is **identical**, every Git blob id is
**identical to the pre-rename blob at `671dad99`**, and `git status` reports all
six as pure renames (`R` → `R` with 100 % similarity, i.e. no content delta).
The original bytes, hashes, blob identities and behavioural-control traceability
(the P3-V2 restoration-hash rows `7774a232…`, `b6897fab…`, `b851a91a…`) are
therefore intact, and the six artifacts remain retrievable at their old **blob**
identities through Git history. No Git history was rewritten.

### C.4 Reference updates (no historical raw result altered)

- `docs/evidence/wp04c2p4-20261208/README.md` §U.1 now names the `.ts.txt` paths
  and records that the gate was corrected by this package (§U.1.1 there).
- `docs/evidence/wp04c2p3v2-20261208/README.md` §H gains a retention note naming
  the rename, the identical hashes/blobs and this package's mapping file.
- Historical raw logs keep their original text, including
  `wp04c2p4/raw/e-lint.txt`, which necessarily still prints the **old** paths.
  That is intentional: it is the record of the failure as measured. The mapping
  table above is the bridge between the old paths in that log and the current
  paths on disk.

### C.5 Measured root lint result (the mandatory gate)

| Run | Command | Result |
| --- | --- | --- |
| Before correction | `npm run lint` | **EXIT 1**, 6 errors, 6 problems (`raw/lint-before.txt`) |
| Source tree only | `npx eslint src` | EXIT 0, no output (`raw/lint-src-before.txt`) |
| After correction (working tree = committed content) | `npm run lint` | **EXIT 0**, no output (`raw/lint-after.txt`) |
| Final committed content | `npm run lint` | **EXIT 0**, no output (`raw/lint-final-committed.txt`) |

**O-1 is closed.** The gate is green through the authorized narrow rename, not by
weakening enforcement.


---

## D. Targeted verification actually executed (nothing else was re-run)

### D.1 The 34 P3 service-level acceptance cases against the P4 candidate (was missing)

The 34 cases were **not** executed against the P4 candidate in the P4 campaign:
`wp04c2p4-20261208` contains no artifact for them, and P4 §T's 491-test inventory
does not include them (they are not members of the 481 gated inventory — P3-V2
§A.1 item 4). Their P4 applicability was therefore `UNVERIFIED` before this
package.

Executed now, with the **archived, byte-identical harness**
(`wp04c2p3v2/raw/p3v2-acceptance.integration.spec.ts.txt`,
sha256 `4567a699…8070`, equal to the copy executed –
`raw/harness-identity.txt`), in an **owned isolated scratch copy**
(`/tmp/wp04c2p4v1/iso`, `node_modules` symlinked to the campaign tree) against an
**owned scratch PostgreSQL 16** container (`wp04c2p4v1-pg`, `127.0.0.1:55432`):

- fresh replay of all 62 accepted migrations on the owned database:
  `0 loaded / 62 found / 62 new / 62 executed`, `EXIT 0`,
  `typeorm_migrations = 62` (`raw/scratch-migrate-summary.txt`);
- `RUN_DB_INTEGRATION=1 DB_DATABASE=gym_test_p3v2_accept npx jest --runInBand
  --runTestsByPath src/finance/services/p3v2-acceptance.integration.spec.ts`
  → **34 passed, 34 total, 0 failed, EXIT 0** (`raw/p3v2-acceptance-p4-candidate.txt`).

The 34 identities are exactly the P3-V2 ones (same order, same titles), covering
inventory writers, PT packages, membership sale/renewal, plan currency policy
G-1, the zero-value boundary and the concurrency/lock-ordering evidence. **The
P3 service-level acceptance set is therefore reproduced against the P4
candidate**, not merely assumed transferable.

### D.2 Local-refusal lifecycle, retry schedule and financial state (was insufficient)

The retained P4 evidence asserts the refusal outcome at `maxAttempts = 1`
(`d-p4-provider.txt`, "refuses an unknown historical currency: no request, no
settlement, no success event") but does **not** measure the retry schedule, the
retry-budget consumption or the terminal state on the worker path, and does not
measure the zero-value lifecycle consequence that P4-OBS-1 depends on.

A temporary diagnostic harness was therefore written **only inside the isolated
scratch copy** (`raw/p4v1-refusal-lifecycle.spec.ts.txt`; no permanent test was
added, removed or modified in the campaign worktree) and executed against the
same owned database:

```
Tests: 4 passed, 4 total   EXIT=0
```

Raw: `raw/p4v1-refusal-lifecycle.txt`. Measured results:

| Case | Measured |
| --- | --- |
| Worker retry path, unknown-currency (`NULL`) payment, `maxAttempts = 3` | attempt 1 → `pending`, `retry_count = 1`, `next_retry_at` set, `gateway_status = 'not_attempted'`, `gateway_response = NULL`, **0 provider calls**; attempt 2 → `pending`, `retry_count = 2`; attempt 3 → `failed`, `retry_count = 3`, `next_retry_at = NULL`, **0 provider calls in total**; invoice still `sent`; **exactly one** `PaymentFailed`, **no** `PaymentSucceeded` |
| Idempotency key across three refusals | unchanged byte-for-byte; no key rotation, no new key, no body constructed |
| Zero-value gateway payment (`0.00`), `maxAttempts = 1` | refused (`… is not positive`), 0 provider calls, payment `failed`, `gateway_status = 'not_attempted'`, `gateway_response = NULL`, invoice **not** settled, `PaymentFailed` only |
| Unsupported/legacy currency (`CHF`) with organization currency `USD` | refused naming `'CHF'`, 0 provider calls, organization currency **not** substituted, invoice not settled |
| Control (supported `USD 12.34`) | exactly one provider call, body `{amount: 1234, currency: 'usd'}`, same `idempotencyKey` object — proves the double is live and the USD body is unchanged |

### D.3 P4-authored hermetic tests re-executed (cheap, and it validates the inventory)

`npx jest --runInBand --runTestsByPath src/finance/provider-money.spec.ts
src/finance/services/stripe-payment-gateway.adapter.spec.ts
src/finance/services/payments.service.spec.ts` → **97 passed, 97 total, EXIT 0**,
split 61 / 22 / 14 exactly as P4 §R.1 states (`raw/test-inventory.txt`).

### D.4 Not re-executed (carried forward, `PRIOR RUN — not re-executed`)

1877 hermetic total, 491 gated integration inventory, 147-check compiled HTTP
gate, behavioural-control campaign, migration-loader 11/11, fresh 62-migration
replay on the campaign template, production permission-catalog run, typecheck,
contracts build, backend build. Rationale: the accepted source identity is
unchanged (`src` subtree `1dd331a8` at `ece78369`, `44f58702`, `671dad99` and
now), and this package changes no code path. Re-running them to fix evidence
filenames would add no information.


---

## E. Evidence reconciliation — the seven owner questions

### E.1 "Four source files and four test files, but the diff summary says five files"

**Resolved: both numbers are correct and describe different sets.**

Exact changed-path inventory of `ece78369`
(`git show --name-status --numstat ece78369`):

| # | Path | Status | +/− |
| --- | --- | --- | --- |
| 1 | `src/finance/provider-money.ts` | added (new source) | +224 |
| 2 | `src/finance/services/payment-gateway.port.ts` | modified (source) | +32 / −5 |
| 3 | `src/finance/services/payments.service.ts` | modified (source) | +43 / −2 |
| 4 | `src/finance/services/stripe-payment-gateway.adapter.ts` | modified (source) | +94 / −23 |
| 5 | `src/finance/provider-money.spec.ts` | added (new test) | +223 |
| 6 | `src/finance/services/provider-currency.integration.spec.ts` | added (new test) | +329 |
| 7 | `src/finance/services/payments.service.spec.ts` | modified (test) | +49 / −4 |
| 8 | `src/finance/services/stripe-payment-gateway.adapter.spec.ts` | modified (test) | +142 / −17 |
| | **Total** | **8 paths (4 source, 4 test)** | **+1136 / −51** |

The `5 files, 360 insertions, 51 deletions` line in P4 §Q was captured **before**
the commit, from `git diff --stat` — which reports only **tracked** modifications.
Those are exactly the five `M` paths (#2, #3, #4, #7, #8): 32+43+94+49+142 = **360
insertions**, 5+2+23+4+17 = **51 deletions** (arithmetic verified). The three
`??` additions (#1, #5, #6) were untracked at that moment and are invisible to
`git diff --stat`; they appear in the commit as `A`. The §Q status block itself
already showed all eight paths, so **no work is unaccounted for** — the summary
line simply had a narrower basis than the table above it. Classified as a
documentation-precision finding (E-1 below), not an unrecorded change.

### E.2 M-1 — a preservation case, not a reproduced defect

P4 §J.1 is headed "MEASURED defects (reproduced in this session)" but its first
row (M-1, USD `12.34`) records a **correct** baseline body. Classification:

| Class | Cases | Evidence |
| --- | --- | --- |
| **Reproduced defects** (baseline sent a wrong request) | M-2 … M-10 = **9 cases** | `wp04c2p4/raw/baseline-provider-requests.json` |
| **Preservation case** (baseline already correct; candidate must not change it) | M-1 = **1 case** | same capture; candidate body re-compared in this package (`raw/usd-body-identity.txt`): baseline and candidate serialize to the identical string `{"amount":1234,"currency":"usd","confirm":true,"metadata":{…}}` with the identical idempotency key |
| **Source findings** (not a measured wrong value) | F-1 binary-float inexactness, F-2 no capability gate = **2 findings** | §J.2 |
| **Characterization only** (explicitly not measured) | §J.3 hypothetical financial consequences | — |

So the correct totals are **9 reproduced defects + 1 preservation case + 2 source
findings**, not "10 measured defects". P4 §Z's "10 measured defects" row is an
over-count of the reproduced-defect class by one; corrected in the P4 README
(§J.1 heading and §Z row) without touching the captures.

### E.3 The 34 additional P3 service-level acceptance cases

Were they executed against the P4 candidate? **No — that was a genuine gap, and it
is now closed.** See §D.1: **34 / 34 passed, EXIT 0** against the P4 candidate on
real PostgreSQL, using the archived harness unchanged. Test identities and
retained reproducible artifacts: `wp04c2p3v2-20261208/raw/
p3v2-acceptance.integration.spec.ts.txt` (harness, sha256 `4567a699…8070`),
`wp04c2p3v2/raw/accept-b-final.txt` (P3 run), and now
`wp04c2p4v1/raw/p3v2-acceptance-p4-candidate.txt` (P4 candidate run). They remain
**temporary verification harnesses**, not permanent regression coverage, and they
are still not counted inside the 481 or the 147.

### E.4 C-15 worker-path assertions: discount and net reconciliation, not just renewal

**Confirmed.** `src/memberships/services/memberships-discount-renewal.integration.spec.ts`
(DB-gated, drives the real `renewDueMemberships` worker entry point) asserts, per
case, the **net** invoice and its lineage rather than only that renewal happened:

- invoice `status = sent`, `subtotal = '80.00'`, `tax_amount = '0.00'`,
  `total_amount = '80.00'` for a 100.00 plan with an in-force 20 % discount;
- one line item with `unit_price = '80.00'` and `line_total = '80.00'`;
- the persisted discount snapshot (`toMatchObject` on the discount row);
- payment `{ amount: '80.00', status: 'succeeded' }` and exactly one
  `attemptWithSavedMethod` call;
- the membership `end_date` extension and exactly one
  `MembershipRenewed.v1` envelope whose `payload.renewalFee` is the **net**
  amount (`80.00`, `93.00`, `87.00` in the tie-break cases).

The tie-break cases additionally prove the discount **selection** reconciles to the
charged net total: with three overlapping in-force rows the winner is chosen by
`MEMBERSHIP_DISCOUNT_TIE_BREAK_ORDER` (`starts_at DESC, created_at DESC, id ASC`)
and the invoice/discount snapshot/`renewalFee` all agree on the resulting net
(`93.00`), and with two rows tied on `starts_at` **and** `created_at` the lower
`id` wins and again reconciles (`87.00`).


### E.5 Production permission-catalog procedure: preserved assertions vs replaced pin

**Confirmed that the checkpoint mismatch was not bypassed silently, and qualified
where the harness is narrower than the committed verifier.**
`raw/permission-catalog-verification.txt` maps every assertion of
`scripts/verify-production-permission-catalog.cjs` to the scratch harness that
actually ran (`wp04c2p4/raw/catalog-check.cjs.txt`):

- **Preserved and asserted on the 62-migration schema:** 63 required keys present
  and active (43 existing + 20 approved additions by decomposition), no duplicate
  name or `resource:action`, every approved addition defined exactly as authorized
  and **un-granted**, and an explicit `ledger.length === 62` with the last
  migration recorded (`AddFinanceInvoiceCurrency1797000000000`). Result: `77`
  permissions, `57` grants, `77` distinct keys, `PASS`, EXIT 0.
- **Replaced, openly:** the committed verifier's `baseline.ledger.length === 57` /
  `current.ledger.length === 58` pin and its
  `ledger[57].name === ProvisionCorePermissionCatalog…` assertion, which cannot
  hold on a 62-migration schema. The harness header states the substitution and
  both packages qualify it (P3-V2 §A.1 item 1, P4 §U); neither claims "the
  committed verifier passed".
- **Not reproduced:** the baseline-relative half (`previous catalog rows
  unchanged`, `no unexpected catalog change`, `grantKeys`/`roleDefinitions`/
  authorization digests unchanged, target/system-identifier identity) and the
  exact-canonical-key equality — they require a P0-03B2 baseline capture that does
  not exist for the 62-migration schema.

Carried-forward claim is therefore **"catalog invariants PASS"**, not "verifier
PASS" (finding E-3).

### E.6 Behavioural controls: exact mutants, intended failures, restoration hashes, restored runs

**Confirmed exhaustively** from the retained artifacts
(`raw/behavioral-controls-verification.txt`), for all seven controls:

| Control | Mutant | Typecheck | Candidate | Mutant (intended failures) | Restored | Pristine = restored = candidate source |
| --- | --- | --- | --- | --- | --- | --- |
| P4-C1 | hardcoded `currency: 'usd'` | EXIT 0 | 22 passed, EXIT 0 | **8 failed**, 14 passed, EXIT 1 | 22 passed, EXIT 0 | `4ad2f7a1…` ✔ |
| P4-C2 | currency from `TENANCY_ORGANIZATIONS.currency` | EXIT 0 | 14 passed, EXIT 0 | **1 failed**, EXIT 1 | 14 passed, EXIT 0 | `29b49a56…` ✔ |
| P4-C3 | `Math.round(Number(amount)*100)` | EXIT 0 | 61 passed, EXIT 0 | **4 failed**, EXIT 1 | 61 passed, EXIT 0 | `e846e79b…` ✔ |
| P4-C4 | fixed ×1000 factor | EXIT 0 | 61 passed, EXIT 0 | **22 failed**, EXIT 1 | 61 passed, EXIT 0 | `e846e79b…` ✔ |
| P4-C5 | capability gate bypassed (unknown → USD) | EXIT 0 | 61 passed, EXIT 0 | **14 failed**, EXIT 1 | 61 passed, EXIT 0 | `e846e79b…` ✔ |
| P4-C6 | `null` currency silently becomes USD | EXIT 0 | 61 passed, EXIT 0 | **4 failed**, EXIT 1 | 61 passed, EXIT 0 | `e846e79b…` ✔ |
| P4-C7 | unsafe-serialization bound widened | EXIT 0 | 61 passed, EXIT 0 | **2 failed**, EXIT 1 | 61 passed, EXIT 0 | `e846e79b…` ✔ |

Each restoration hash equals its archived pristine snapshot **and** the accepted
candidate file at `671dad99` (`git cat-file -p 671dad99:<path> | sha256sum`), and
each mutant hash differs from it — so the mutants were real edits to the real
files, and the candidate was genuinely restored. The disclosed first C3
control-setup failure (mutant did not compile; 0 tests executed) is retained as a
setup failure and is **not** counted as detection.

### E.7 The "103 P4-specific tests" figure

**Not reproducible from any retained artifact.** Measured instead
(`raw/test-inventory.txt`):

- P4-**authored** test identities: **107** = 97 hermetic (61 `provider-money.spec.ts`,
  22 adapter spec, 14 `payments.service.spec.ts`) + 10 gated
  (`provider-currency.integration.spec.ts`);
- P4-**added** tests after identity reconciliation with the P3 inventories: **90**
  = 80 hermetic (+61 new file, +18 adapter growth 4→22, +1 service growth 13→14)
  + 10 gated.

**No double counting**: the 97 hermetic tests are inside the 1877 and absent from
the 491; the 10 gated tests are inside the 491 stage 1 and skipped (not executed)
in the hermetic suite; the 34 P3 acceptance cases and the 147 HTTP checks are
members of neither inventory. `103` matches none of 97, 107, 90 or 107+; it is
recorded as an unsubstantiated figure (finding E-4), not as a failed gate — every
count it could have summarised is measured and passing.


---

## F. Retry, refusal and idempotency qualification (source read + measured)

Source inspected at `671dad99` (`src` subtree `1dd331a8`):
`src/finance/provider-money.ts`, `stripe-payment-gateway.adapter.ts`,
`payment-gateway.port.ts`, `payments.service.ts`
(`resolveAuthoritativePaymentCurrency`, `attemptWithSavedMethod`,
`applyGatewayOutcome`), `payment-retry.service.ts`,
`src/shared/workers/payment-retry.worker.ts`, `memberships.service.ts:540-640`.

| Claim | Verified | Basis |
| --- | --- | --- |
| A locally refused request generates **no** external request | **yes** | `charge()` converts amount/currency *before* `paymentIntents.create`; a `ProviderRequestRefusal` returns `refusal()` and never reaches the SDK. Measured: 0 calls in every refusal case (§D.2) |
| Refusal is distinguishable from a provider failure | **yes** | refusal outcome: `gatewayStatus: 'not_attempted'`, no `gatewayResponse`, `failureCode` = `PROVIDER_*`/`REFUND_*`; provider failure: `gatewayStatus: 'failed'` + `gatewayResponse` JSON. Persisted verbatim by `applyGatewayOutcome` (measured: `gateway_status='not_attempted'`, `gateway_response IS NULL`) |
| No inappropriate invoice settlement | **yes** | settlement happens only on `outcome.succeeded`; the invoice stayed `sent` in all four diagnostic cases |
| No false `PaymentSucceeded` | **yes** | only the success branch writes `PAYMENT_SUCCEEDED`; measured: exactly one `PaymentFailed`, no `PaymentSucceeded` — including after three consecutive refusals |
| No changed body under an existing key **by the refusal path** | **yes** | refusals submit nothing; the idempotency key was byte-identical across three refusals |
| USD pay-in body unchanged (in-flight USD keys stay valid) | **yes** | baseline vs candidate serialize identically (`raw/usd-body-identity.txt`); full-object assertion in the adapter spec; measured live body `{amount:1234,currency:'usd'}` with the same key |
| Historical/ambiguous operations not auto-reconstructed | **yes for currency** | a pending pre-P4 payment with `NULL`/unsupported currency is refused, never re-denominated; three refusals then terminal `failed` — **except** the supported-currency case in R-1 |

### F.1 Measured lifecycle consequences (both owner-approved observations)

- **Staff path** (`PaymentsService.process`, `maxAttempts = 1`): one refusal →
  `retry_count = 1`, `next_retry_at = NULL`, payment terminally `failed`, one
  `PaymentFailed.v1`, invoice untouched.
- **Worker path** (`PaymentRetryService.retryDuePayments` →
  `attemptWithSavedMethod`, `MAX_ATTEMPTS = 3`): a refusal **consumes the retry
  budget** — `pending` + backoff after attempts 1 and 2, terminal `failed` on
  attempt 3 — with zero provider traffic each time and exactly one
  `PaymentFailed.v1` at the end. `findDueRetries` keeps selecting such a row until
  the ceiling; there is no "refused, do not retry" short-circuit. That is the
  pre-existing lifecycle applied to a new failure class, not a new mechanism.
- **Renewal auto-collection** (`memberships.service.ts:598`, `maxAttempts = 1`):
  the attempt runs after the renewal transaction commits, and the membership term
  is extended **only** if the payment ends `succeeded`. A fully discounted `0.00`
  renewal therefore ends `failed` and the term is not extended — the same terminal
  outcome the pre-P4 code reached by sending `amount: 0` and being rejected, now
  reached without an external request. **No lifecycle correction is made or
  implied**; locally settling a zero-value renewal would settle a financial record
  without external collection and is a separate authorization.


### F.2 R-1 — residual, disclosed, deployment-blocking (not a P4 defect)

P4 §N-3/§N-4 require `pending`/ambiguous payments to be drained before deploy,
because a **non-USD** payment created before P4 holds a key whose old body said
`usd`. **No code enforces that drain.** A pre-P4 `pending` row whose invoice
currency **is** supported is still selected by `findDueRetries` and re-driven
through `attemptWithSavedMethod`, which now builds the corrected body under the
**same** idempotency key; the provider rejects a reused key with a different body
and the existing failure path records that as a provider failure
(`GATEWAY_ERROR`), consuming retry budget. Consequences: no wrong-currency charge
is possible and no settlement occurs, but such a row can end terminally `failed`
with a provider-shaped error instead of being drained operationally.

Recorded as a **pre-deployment procedure** (same class as D-1…D-3), already
disclosed as N-3/N-4 — not an implementation defect and not part of P4's
authorized scope. The smallest in-code guard (refuse to re-drive a payment whose
last observed provider attempt predates the currency fix) would be a **new
behavioural change requiring separate authorization**: not implemented, not
recommended unilaterally, not required for local closure, and **required** before
any deployment holding pending non-USD rows. Owner item **O-2**.

### F.3 Provider refund dependency re-confirmed

`PaymentGatewayPort.refund` has **no production caller**: the only production
injections of `PAYMENT_GATEWAY` are the `finance.module.ts` binding,
`PaymentsService` and `PaymentRetryService`; `RefundsService` deliberately does
not inject it (P3-02), and the DEF-14 webhook refund branch is gone. Manual
refunds (`RefundsService.create`, `finance:refund`) remain the supported workflow
and are untouched. The fail-closed `REFUND_PROVIDER_IDENTITY_UNRESOLVED` therefore
blocks nothing that worked before. Provider refunds stay blocked pending durable
provider identity (WP-04C1A/B) plus authoritative external settlement evidence
(WP-04C3) — **neither is implemented here**.

### F.4 Capability limitations retained (no invented limits, no silent waiver)

| Item | Status | Consequence |
| --- | --- | --- |
| D-1 per-currency minimum charge amounts / tighter card-network ceilings | **unresolved prerequisite**; only part of the documented minimum table was retrievable | no local pre-refusal; an under-minimum amount follows the provider's own rejection into today's `PAYMENT_NOT_SUCCEEDED` path. **Stated gap:** P4 admission is `> 0` minor units plus the eight-digit ceiling, **not** a full per-currency provider amount-eligibility model |
| D-2 per-account currency / payment-method availability | **unresolved prerequisite** | a legitimately constructed request can still be refused by the merchant account; not claimed otherwise |
| D-3 settlement-currency configuration | **unresolved prerequisite** (account setting) | out of scope; CUR-01 excludes FX |
| Locally verified invariants | **verified** | seven two-decimal currencies only; exact decimal conversion (no float, no rounding, no truncation); `1 ≤ minor ≤ 99 999 999`; `Number.isSafeInteger` asserted on the returned value; no default/guess/fallback denomination |
| Documented-but-unimplemented provider constraint required by P4 | **none identified** | the one documented constraint P4 could not retrieve (per-currency minimums) is *not* required for correct construction of a request; it is a deployment eligibility fact and is recorded as D-1 rather than waived |


---

## G. Carried-forward verification and its applicability

All items below were produced against the **identical source identity** that is
still present (`src` subtree `1dd331a8`, unchanged at `ece78369`, `44f58702`,
`671dad99` and now; `git diff --stat ece78369 671dad99` touches only `docs/`).
They are graded **PRIOR RUN — not re-executed**, and this package adds no claim of
having repeated them.

| Gate | Reported | Grade | Artifact |
| --- | --- | --- | --- |
| Full hermetic unit suite | 1877 passed, 0 failed, 491 skipped-by-design | PRIOR RUN | `wp04c2p4/raw/f-unit-suite.txt`, `.exit` (EXIT 0) |
| Gated PostgreSQL inventory | 491 passed, 0 failed, 0 unexecuted | PRIOR RUN | `wp04c2p4/raw/d-runner.txt`, `raw/d-*` |
| P4-authored tests | 97 hermetic + 10 gated | **PARTLY RE-EXECUTED**: 97 hermetic re-run here, 97/97 EXIT 0; 10 gated PRIOR RUN | `wp04c2p4v1/raw/test-inventory.txt`, `wp04c2p4/raw/d-p4-provider.txt` |
| Compiled HTTP gate | 147 passed, 0 failed, 0 skipped | PRIOR RUN | `wp04c2p4/raw/f-http-gate.txt`, `.exit` (EXIT 0) |
| HTTP definitions unchanged | 147, byte-identical, unique | **RE-VERIFIED here** | `wp04c2p4v1/raw/http-definition-comparison.txt` |
| Behavioural controls | 7/7 detected and restored | **RE-VERIFIED here from retained artifacts** (hashes, exit codes, failing counts, pristine = candidate source) | `wp04c2p4v1/raw/behavioral-controls-verification.txt` |
| Migration-loader fitness | 11/11 | PRIOR RUN | `wp04c2p4/raw/e-migration-loader.txt` (EXIT 0) |
| Production permission-catalog assertions | PASS | PRIOR RUN, scope-qualified per §E.5 | `wp04c2p4/raw/e-permission-catalog.txt` (EXIT 0) |
| Fresh migration replay | 62/62 | **also re-measured here on an owned scratch cluster** (62/62 EXIT 0) | `wp04c2p4v1/raw/scratch-migrate-summary.txt` |
| 62 accepted migration identities | preserved | **RE-VERIFIED here**, hash-for-hash | `wp04c2p4v1/raw/migration-hash-comparison.txt` |
| Root typecheck / contracts build / backend build | PASS / PASS / PASS | PRIOR RUN | `wp04c2p4/raw/e-typecheck.txt`, `e-contracts.txt`, `e-build.txt` |
| Root lint | EXIT 1 (6 archived-artifact errors) | **SUPERSEDED here: EXIT 0** | `wp04c2p4v1/raw/lint-before.txt`, `lint-after.txt`, `lint-final-committed.txt` |

The one prior-run result this package **does not** carry forward unchanged is the
root lint gate, because it has been corrected (§C.5). Everything else stands as
reported, at the same source identity, with the qualifications in §E.

---

## H. Findings

| # | Finding | Class | Severity | Blocking |
| --- | --- | --- | --- | --- |
| **E-1** | P4 §Q's `5 files, 360 insertions, 51 deletions` describes the five *tracked* modifications only; the commit contains 8 paths (+1136/−51). No unrecorded work; documentation basis was narrower than its table | documentation precision | low | no |
| **E-2** | P4 §J.1 lists the M-1 preservation case under a "MEASURED defects" heading and §Z totals "10 measured defects"; the correct split is **9 reproduced defects + 1 preservation case + 2 source findings** | evidence classification | medium | no (correction recorded here and reflected in the P4 README) |
| **E-3** | The permission-catalog claim rests on a harness that replaces the 58-migration pin openly but does **not** reproduce the baseline-relative assertions or the exact-canonical-key equality; the supportable claim is "catalog invariants PASS" | evidence qualification | medium | no |
| **E-4** | "103 P4-specific tests" is not reproducible from any artifact; measured inventory is 107 authored / 90 added | unsubstantiated figure | medium | no |
| **E-5** | P4 §I says the byte-identical USD body is "asserted by a test"; the test asserts deep equality of the complete parameter object, and the serialized bodies were shown identical in this package | documentation precision | low | no |
| **R-1** | No code enforces the drain prerequisite (N-3/N-4) for pre-P4 pending non-USD payments; the worker will re-drive them under an existing key with a changed body and record the provider's rejection as a failure | residual lifecycle dependency | medium | **yes — before any deployment holding such rows** (owner item O-2); not blocking local closure |
| **O-1** | Root lint red from six P3-V2 `.ts` evidence artifacts | gate | high | **RESOLVED** — EXIT 0 measured (§C.5) |

No contradiction between a measured finding and the closure verdict: R-1 is a
deployment-procedure prerequisite, and every gate that P4 claims is either
re-verified here or carried forward from an artifact with its own exit status.


---

## I. Preservation, resource ownership and cleanup (MEASURED)

### I.1 Owned resources — created and removed by this package

| Resource | Identity | Removed | Verification |
| --- | --- | --- | --- |
| PostgreSQL container `wp04c2p4v1-pg` | `postgres:16-alpine`, `127.0.0.1:55432`, StartedAt `2026-12-08T07:37:37.791950481Z` | yes (`docker rm -f`) | absent from `docker ps -a`; port 55432 no longer listening |
| Database `gym_test_p3v2_accept` (62 migrations) | inside the owned container | removed with the container | container gone |
| `/tmp/wp04c2p4v1/{iso,raw}` isolated scratch copy | `node_modules` symlinked; no campaign file mutated | yes (`rm -rf`) | directory absent |

`raw/containers-before-cleanup.txt` lists every container before removal;
`raw/preexisting-services-before-cleanup.txt` records the owned resource alongside
the pre-existing services; `raw/containers-after-cleanup.txt` is the post-removal
list.

### I.2 Pre-existing services — verified unchanged

`raw/preexisting-services-before-cleanup.txt` vs
`raw/preexisting-services-after-cleanup.txt`, identical for the pre-existing pair:

```
/gym-postgres StartedAt=2026-12-08T05:45:05.612778725Z Image=postgres:16-alpine
/gym-redis    StartedAt=2026-12-08T05:45:05.190658473Z Image=redis:7-alpine
```

Both strings are **byte-identical to the P4 package's own before/after artifacts**,
so the instances were neither restarted nor replaced. Nothing was started,
stopped, migrated or mutated on `gym-postgres`, `gym-redis`, the system cluster on
`127.0.0.1:5432`, or any other container. No production system, credential or
provider was contacted.

### I.3 Protected-worktree fingerprint (five worktrees, committed recorder)

Recorder: `wp04c2p3v2-20261208/raw/preservation-method.py.txt` (unchanged
semantics, unchanged five-worktree scope), run from `/home/cyberbeast/Projects`.

| Point | sha256 | Expected `460725ca…` |
| --- | --- | --- |
| before-state, before any change (`raw/preservation-before.json`) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` | **exact** |
| after-cleanup, changes still uncommitted (`raw/preservation-after-cleanup.json`) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` | **exact** |
| post-commit (`raw/preservation-post-commit.json`, recorded in the follow-up commit) | `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` | **exact** |

Fingerprint-level inspection only: no protected worktree was opened, modified,
reset or touched at file level. WP-04D's historical chain of custody remains
**UNVERIFIED** and is not remediated here.


---

## J. Standing dispositions and closure disposition

### J.1 Standing dispositions (maintained, unchanged)

P1, P2 and **P3 bounded local closure**; **F-22 OPEN**; **F-11 PARTIAL**;
**ML-08 unresolved**; **WP-04C1A/B deferred** pending explicit implementation
authorization; **F-21d, F-32, F-38, F-46 OPEN**; **R-04 PARTIAL** (assigned to
P5); **R-07 unresolved** (assigned to WP-04F1); PT- and inventory-wide monetary
remediation deferred; provider refund identity and external settlement
reconciliation pending (WP-04C1A/B, WP-04C3); historical reporting and database
backstops pending P5; **WP-04D historical chain of custody UNVERIFIED**;
**gateway expansion BLOCKED**; **WP-04 OPEN**; **pilot NO-GO**; **production
NO-GO**. P5, WP-04C3, WP-04E, WP-04F1 and WP-05 are **not started**.

### J.2 Owner items

| Item | Status |
| --- | --- |
| **O-1** — root lint red from six P3-V2 `.ts` evidence artifacts | **CLOSED**: renamed to `.ts.txt`, bytes/hashes/blobs preserved, root lint `EXIT 0` measured before and after the commit, ESLint configuration untouched |
| **O-2** — no code enforces the drain prerequisite for pre-P4 pending non-USD payments (finding R-1) | **OPEN, deployment-blocking, not locally blocking**: either an operational drain procedure or a separately authorized in-code guard. Neither is implemented here |
| **O-3** — `wp04c2p4/raw/e-lint.txt` still prints the pre-rename paths | **ACCEPTED BY DESIGN**: it is the historical record of the failure; `raw/path-mapping.txt` is the bridge between the old paths in that log and the current paths on disk |
| **O-4** — evidence artifacts previously used an executable `.ts` extension | **CLOSED going forward**: inert extensions are the standard for raw source evidence; this package's own snapshots use `.ts.txt` |

### J.3 Closure disposition

**Recommend bounded local closure of WP-04C2-P4**, on this measured basis:

| Acceptance requirement | Result |
| --- | --- |
| Checkpoint, ancestry, clean worktree, source identity | exact (§B) |
| 62 accepted migration identities and hashes | preserved, re-verified (§B) |
| 147 HTTP gate definitions, byte-for-byte, in order, unique | preserved, re-verified (§B, §G) |
| `decimal.js` exact `10.6.0`; manifests, lockfile, contracts, permissions, configuration | unchanged (§B) |
| Root lint, complete command, actually executed | **EXIT 0** (§C.5) — was EXIT 1 |
| Prior verification carried forward at the same source identity | 1877 / 491 / 147 / 7 controls / 11 loader / catalog PASS / 62 replay / typecheck + contracts + build (§G) |
| Missing acceptance case executed | 34/34 P3 service-level cases against the P4 candidate, EXIT 0 (§D.1) |
| Refusal lifecycle, retry scheduling and financial state | measured, 4/4 EXIT 0 (§D.2) |
| Seven evidence qualifications reconciled | §E.1–E.7, findings E-1…E-5 |
| Preservation, resource ownership and cleanup | §I, fingerprint `460725ca…` at all three points |

Closure here means **provider currency selection and exact amount conversion are
implemented and verified at the application layer against controlled local
provider doubles; the mandatory root lint gate is green; the evidence
qualifications are reconciled and the residual deployment prerequisites are
named.** It does **not** mean the monetary subsystem is complete. Payment identity
(WP-04C1A/B), external settlement reconciliation (WP-04C3), historical currency
provenance, reporting currency and database backstops (P5), provider refunds
(blocked), gateway expansion (BLOCKED) and per-account capability facts (D-1,
D-2, D-3) all remain open.

**Pilot stays NO-GO. Production stays NO-GO. WP-04 stays OPEN.**

---

## K. Commit and tree identities

| Step | Commit | Tree | Contents |
| --- | --- | --- | --- |
| Starting checkpoint | `671dad9999f1ccb665c098556fa59a01ddfa8b7d` | `71bb1341162e738dd5fb30e35d8d8574d2d8d411` | accepted P4 implementation + evidence + preservation |
| **1. O-1 hygiene + this package** | `1607549bf3f4b7c8b16aff35bddde4b13b24e681` | `3f7759e2b8486f3ddc4dc7fa33dbf90f3c1bbde6` (parent `671dad99`) | six R100 renames to `.ts.txt`, `docs/evidence/wp04c2p4v1-20261208/**`, two P4/P3-V2 README reference updates — 36 paths, +1684/−3 |
| **2. Post-commit preservation** | the follow-up commit (a commit cannot contain its own OID; identify it as the child of `1607549b` with the message *"docs(finance): record the WP-04C2-P4-V1 post-commit preservation fingerprint"*) | — | `raw/preservation-post-commit.json`, `raw/lint-final-committed.txt`, `raw/commit-identities.txt`, §K identities |

`raw/commit-identities.txt` is the machine-readable form. Source identity is
unchanged throughout: `src` subtree `1dd331a8fe592fcfaeffb38965caa0331e1b0799`
at `671dad99`, at commit 1 and at every later commit of this package.

Exact documentation-only changed-path inventory of this package (no source, test,
migration, dependency, contract, permission or gate path):

```
 docs/evidence/wp04c2p3v2-20261208/README.md                                   | modified (retention note)
 docs/evidence/wp04c2p3v2-20261208/raw/c-C3-pristine.ts  -> …-pristine.ts.txt | rename, 100% similarity
 docs/evidence/wp04c2p3v2-20261208/raw/c-C4-pristine.ts  -> …-pristine.ts.txt | rename, 100% similarity
 docs/evidence/wp04c2p3v2-20261208/raw/c-C5-pristine.ts  -> …-pristine.ts.txt | rename, 100% similarity
 docs/evidence/wp04c2p3v2-20261208/raw/c-C6-pristine.ts  -> …-pristine.ts.txt | rename, 100% similarity
 docs/evidence/wp04c2p3v2-20261208/raw/c2-C3-pristine.ts -> …-pristine.ts.txt | rename, 100% similarity
 docs/evidence/wp04c2p3v2-20261208/raw/c2-C4-pristine.ts -> …-pristine.ts.txt | rename, 100% similarity
 docs/evidence/wp04c2p4-20261208/README.md                                     | modified (O-1 path + superseding note, §J.1/§Z classification fix)
 docs/evidence/wp04c2p4v1-20261208/README.md                                   | new
 docs/evidence/wp04c2p4v1-20261208/raw/**                                     | new (see `raw/evidence-manifest.txt`)
```


---

## L. Durable verification ledger

| Requirement | Evidence identity | Measured result | Raw artifact | Remaining limitation |
| --- | --- | --- | --- | --- |
| Checkpoint, ancestry, clean worktree, source identity | §B | exact, all five checkpoints ancestors | `raw/checkpoint.txt` | — |
| Protected-worktree preservation | recorder, 5 worktrees | `460725ca…` before / after-cleanup / post-commit | `raw/preservation-*.json` | fingerprint level only |
| Root lint reproduction | §C.1 | EXIT 1, 6 parse errors, all in P3-V2 artifacts | `raw/lint-before.txt` | — |
| Lint scope inspection | §C.2 | `--ext .ts` root scope, override limited to src/packages/scripts, no `.eslintignore` | `raw/lint-config-inspection.txt` | configuration NOT modified |
| **Root lint after correction** | §C.5 | **EXIT 0** (working tree and final committed content) | `raw/lint-after.txt`, `raw/lint-final-committed.txt` | — |
| Source-only lint | §C.1 | EXIT 0, no output | `raw/lint-src-before.txt` | — |
| O-1 artifact preservation | §C.3 | 6 renames, sha256 and blob ids identical, 100 % similarity | `raw/path-mapping.txt` | raw pre-rename lint log keeps old paths (O-3) |
| 62 migration identities | §B | hash-for-hash identical to the accepted list | `raw/migration-hashes-now.txt`, `raw/migration-hash-comparison.txt` | — |
| 147 HTTP definitions | §B | byte-identical, in order, 147 unique ids, 0 duplicates | `raw/http-definitions-now.txt`, `raw/http-definition-comparison.txt` | gate itself not re-run |
| Dependency / manifest / contract / permission / configuration preservation | §B | `decimal.js` 10.6.0 exact; all blobs unchanged; zero non-`docs/` diffs | `raw/dependency-and-manifest-preservation.txt` | — |
| 34 P3 service-level cases on the P4 candidate | §D.1 | **34 / 34 passed, EXIT 0** on owned PostgreSQL (62 migrations replayed) | `raw/p3v2-acceptance-p4-candidate.txt`, `raw/scratch-migrate-summary.txt`, `raw/harness-identity.txt` | temporary harness, not permanent coverage |
| Local-refusal lifecycle / retry / idempotency | §D.2 | **4 / 4 passed, EXIT 0**; 0 provider calls, no settlement, no success event, key unchanged | `raw/p4v1-refusal-lifecycle.txt`, `raw/p4v1-refusal-lifecycle.spec.ts.txt` | isolated scratch copy; diagnostic only |
| P4-authored hermetic tests | §D.3 | 97 passed (61 / 22 / 14), EXIT 0 | `raw/test-inventory.txt` | 10 gated tests not re-run |
| Behavioural controls | §E.6 | 7/7: mutant hashes differ, restoration hashes equal pristine **and** the candidate source, intended failures 8/1/4/22/14/4/2 | `raw/behavioral-controls-verification.txt` | PRIOR RUN artifacts, verified not re-executed |
| Permission-catalog qualification | §E.5 | invariants PASS on 62-migration schema; baseline-relative assertions not reproduced | `raw/permission-catalog-verification.txt` | claim limited to catalog invariants |
| Changed-path inventory / diff-summary discrepancy | §E.1 | 8 paths (+1136/−51); `5 files / 360 / 51` = tracked-only view, arithmetic verified | this document | — |
| M-1 classification | §E.2 | 9 reproduced defects + 1 preservation case + 2 source findings | `raw/usd-body-identity.txt` | — |
| Test-inventory reconciliation | §E.7 | 107 authored / 90 added; "103" unreproducible | `raw/test-inventory.txt` | — |
| Cleanup and pre-existing services | §I | owned container and scratch dirs removed; pre-existing pair byte-identical to P4 artifacts | `raw/containers-*.txt`, `raw/preexisting-services-*.txt` | — |
| Owner dispositions | §A, §J | O-1 closed; O-2 open (deployment); O-3 accepted; O-4 closed | this document | — |

