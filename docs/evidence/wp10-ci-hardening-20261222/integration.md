# WP-10 CI workflow hardening local integration

**CLOSED — BOUNDED LOCAL SCOPE.** On 22 December 2026 IST the owner accepted the independent review and authorized a local fast-forward of the exact workflow candidate.

| Checkpoint | Verified identity |
| --- | --- |
| Target branch | `integration/continuation-20261201` |
| Candidate branch | `codex/wp10-ci-hardening-c694c28e` |
| Campaign baseline | `c694c28e2df573a43258a4dc3fb46b663a81e271` |
| Baseline tree | `9726ea4f5058df3dbf689b94ad11e27a972b55a3` |
| Integrated implementation | `d528e86da3f1c0d58e4ebe2efd1b695d17698783` |
| Integrated tree before closure documentation | `c760fcdb3e45a63feaf871b6a91cfc8137d4acf8` |
| Integrated workflow SHA-256 | `7014fdf0634867b8bfa34cf5058d55d22b90d128f2efeb26348be11d68b8530c` |

## Independent review and owner decision

The non-authoring Codex reviewer `/root/review_ci_candidate` returned **PASS** for the exact accepted commit and tree. The retained reviewer session `01a29e81-ee3c-7b53-929d-3aa7d546ebd0`, completed turn `01a29e81-ee58-7a93-84d8-4f176bd2c5e2`, contains the original verdict under message `msg_019e267285603d5c016b2aa0a59a4087d0ad7da964db322ef0`. The parent chat “Review WP-10 ESLint remediation” (`01a29a31-2196-7680-869a-d6f259a836a5`) retains the candidate handoff and independent review summary. The owner's acceptance and fast-forward authorization are recorded there under message `01a29e87-4fab-74f1-8fb5-86bbc73a010a`.

The workflow is the implementation commit's only changed file. Reversing the seven annotated SHA pins and four explicit boolean `persist-credentials: false` settings reproduced the baseline workflow byte for byte and as parsed YAML. This verifies preservation of check identities, permissions, triggers, job and matrix structure, service configuration, Node selection, npm caching and install commands, timeouts, concurrency, and the main-only image build restriction.

The reviewer confirmed both upstream `v4` and `v4.4.0` tags, GitHub's verified commit signatures and the pinned action inputs. Checkout resolves to `11d5960a326750d5838078e36cf38b85af677262` and Setup Node to `49933ea5288caeca8642d1e84afbd3f7d6820020`. The implementation commit records the matching action-manifest digests. [Checkout release](https://github.com/actions/checkout/releases/tag/v4.4.0) · [Setup Node release](https://github.com/actions/setup-node/releases/tag/v4.4.0)

## Integration and preservation

Both worktrees were clean and the candidate had exactly one parent, the authorized baseline. The fast-forward produced the accepted HEAD and tree with a clean campaign checkout before any documentation edits. Preservation checks before and after the fast-forward verified all 68 published migrations, the accepted contract files including the two previously authorized dev pins, all five protected worktrees, the prior failed attempt and retained evidence. The WP-10 shared ESLint 105-input seal reverified at SHA-256 `875a6dc0f3a9902f16282867e01ce2ed84ad694813b111f7639b70ef7c326ce2`. The bounded verification and independent review were reused.

Hosted CI on this candidate remains **UNVERIFIED**. The upstream npm and Next.js bundled minimatch findings remain **OPEN**. Historical API builder and packaged web release identities for `66aed1e8` remain unverified. F-46 OPEN, R35 PARTIAL, dependency-security release FAIL, F-25 HOLD, recovery PENDING and pilot/production NO-GO.
