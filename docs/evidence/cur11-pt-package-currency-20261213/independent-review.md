# Independent disposition

**PASS for bounded CUR-11 PT package currency compatibility.** The reviewer
did not implement or modify the candidate. The exact source, probe and
compiled-input hashes matched before and after replay. A separately owned
PostgreSQL 16.15 and Redis environment reproduced all 33 case IDs with
33 PASS, 0 FAIL, 0 SKIP, exit 0 and empty stderr.
[Independent receipt](raw/independent.json) · [Frozen input hashes](raw/reviewed-inputs.sha256)

The reviewer confirmed that the package service enforces the registry after
currency resolution, retains the organization lock and checks before package
persistence. The probe uses a test-only route. It verifies genuine Nest HTTP
400 responses and 32 unchanged monitored relations on each refusal.
The existing historical JPY payout and CHF clawback kept their booked values,
package snapshots and prior earned events.

The reviewer verified the 67 migration hashes, five protected-worktree
fingerprints and preservation of the contracts, dependency manifests and
accepted prior evidence. The independent test listener, database and cache
containers, and reviewer scratch directory were removed.
[Independent cleanup](raw/independent-cleanup.txt)
