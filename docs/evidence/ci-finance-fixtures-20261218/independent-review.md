# Independent acceptance of the historical finance CI candidate

18 December 2026. The non-authoring reviewer `finance_ci_acceptance` inspected the implementation and evidence read-only. The review covered sealed commit `90e0018dc9af1f5c21e5922b0a5738bc7123f49a` and tree `3d9937e03b723652822da7aa0a6130fd3dfa004f`. The reviewer verified all 84 manifest entries against both the sealed Git blobs and checkout bytes. The manifest SHA-256 is `c72304b2dd1922d497610beed5fbf1f4ee3f3e3cb36af4f1744ea03a3d5eac3b`. [Reviewed inputs](reviewed-inputs.sha256)

## Historical finance local scope — PASS

The reviewer matched the 54 case identities in both parallel runs to the sealed SEC-08 results, confirmed the migration 65 seed point and exact ordered three-migration tail on all four owned databases, and verified the shared database digest and before-and-after preservation records. The reviewer confirmed the failure and interruption controls, all 68 migration hashes at both pins and zero root and web production audit findings. [Verification totals](raw/verification-summary.json)

## Overall integration gate — FAIL

All 629 shared case identities had the same statuses at the candidate and accepted baseline. The primary messages for the 80 failing cases matched after normalizing one generated UUID and excluding stack locations. The shared integration failure prevents campaign fast-forward. GitHub-hosted CI and the compiled API gate sit outside this local replay. The reviewer found that source and configuration whitespace checks passed and identified whitespace in the verbatim raw logs. The candidate checkout was clean and the campaign ref remained at `0829d613d885781010e6d9bd158dcd36b1c711ec`. [Shared test results](raw/shared-tests.json) · [Baseline test results](raw/shared-baseline-tests.json)
