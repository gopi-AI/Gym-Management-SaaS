# WP-05 / F-12 member identifier local integration

**CLOSED — BOUNDED LOCAL SCOPE.** On 22 December 2026 IST the owner accepted the identifier-only F-12 candidate and its independent review in “OWNER DECISION - WP-05 / F-12 Acceptance and Local Integration” and authorized the local fast-forward of the exact candidate. The decision accepts one additive foreign key migration and the settlement-cutover test setup pin to its original historical migration set.

## Identities and integration

| Checkpoint | Verified identity |
| --- | --- |
| Target branch | `integration/continuation-20261201` |
| Candidate branch | `codex/wp05-f12-c8141401` |
| Campaign baseline | `c81414017d58af587605ee0fe8672f4e1a74a22f` |
| Baseline tree | `9020cbc2502621435797da0f09fb5f908d6a8178` |
| Integrated implementation | `5d07240d8fe701f5d2c665126d509bbdb0ba0d70` |
| Integrated tree before closure documentation | `cb7295bfff75ab87822d6d5582efde55b3445f67` |
| Migration | `AddMemberIdentifierMemberForeignKey1798000000006` |
| Migration source SHA-256 | `c91f727301a662bb388e0c723cd90f1dd3ab21e626e234b8951fa1c6582d4fc0` |
| Candidate evidence seal | 80 files, SHA-256 `928da98a589db0e3612d5e9bf29d652e1d28f46546d18bc151257ea25c61dadc` |

Both worktrees were clean at preflight, and the candidate's sole parent matched the authorized baseline. The checked diff contained one additive migration and the authorized settlement-cutover fixture change. After the fast-forward, the clean campaign checkout returned the accepted HEAD and tree before any closure documentation was written.

```text
Updating c8141401..5d07240d
Fast-forward
5d07240d8fe701f5d2c665126d509bbdb0ba0d70 cb7295bfff75ab87822d6d5582efde55b3445f67 c81414017d58af587605ee0fe8672f4e1a74a22f
```

The 68 published migration checksums, 12 accepted contract files and all five protected worktree fingerprints matched their retained baselines. The previous WP-10 shared ESLint, F-01 supplement and R1 custody seals were rechecked. The candidate's original seal and review are retained in the candidate worktree under `coverage/wp05-f12`. [Candidate seal](../../../../gym-saas-wp05-f12-c8141401/coverage/wp05-f12/SHA256SUMS)

## Independent acceptance and scope

Non-authoring reviewer `/root/wp05_independent_acceptance` returned **PASS** for the integrated commit and tree. The attributable review is sealed under SHA-256 `4c1306e35102666686a9a126ab544486d4df4d7995a75db39eeb5351c8d12ac3`. The PostgreSQL 16.15 replay independently confirmed fresh 69-entry replay, exact 68→69 upgrade, no-op repeat, atomic rejection of a seeded orphan, both insert/delete lock orderings, and reversal. Identifier HTTP checks showed owned operations and matching tenant refusals with no persisted effects on denial. The current HTTP gate passed 55 checks and targeted Jest passed 72. Integration reused the retained verification. [Independent review](../../../../gym-saas-wp05-f12-c8141401/coverage/wp05-f12/independent-review.md)

```sql
ALTER TABLE public."MEMBERS_MEMBER_IDENTIFIERS"
ADD CONSTRAINT "FK_members_member_identifiers_member_id"
FOREIGN KEY ("member_id") REFERENCES public."MEMBERS_MEMBERS" ("id")
ON DELETE NO ACTION ON UPDATE NO ACTION NOT DEFERRABLE;
```

The constraint is validated. Reversal drops only the new constraint. The legacy `memberId` foreign key and the ORM mappings remain intact. The new foreign key enforces parent existence. Existing application authorization supplies tenant scope.

Independent settlement-cutover replay passed 3/3. Every ordered 68-entry inventory matched the historical baseline, including the 68→67→68 reversal and reapply. The separate opt-in PT HTTP fixture's exact 67-migration assertion stopped the accepted 68-migration control and 69-migration candidate before the remaining PT cases. Those downstream assertions were unexecuted in both runs. The fixture is unchanged and requires separate owner disposition. The earlier independently accepted 67-migration PT replay retains its historical scope.

## Outstanding decisions and rollout

Production rollout still requires separately accepted evidence for existing orphan prevalence, DDL lock duration and validation timing, application and database writer coordination, migration-runner mutual exclusion, and deployment sequencing and rollback readiness. Production inspection, repair, migration and deployment require separate authority. The broader F-12 catalog findings and the post-payout cancellation and payout-create replay decisions remain open. P3-11, P3-12 and R03 retain their independently accepted bounded evidence.

F-46 OPEN · R35 PARTIAL · dependency-security release FAIL · F-25 HOLD · recovery PENDING · pilot/production NO-GO.
