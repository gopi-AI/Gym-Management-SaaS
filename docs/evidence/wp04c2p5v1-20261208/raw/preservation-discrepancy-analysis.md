# Preservation discrepancy analysis — accepted 460725ca… vs P5b f07ceb4c…

Status: **RESOLVED — continuity ESTABLISHED.** The discrepancy was in the recorder, not
in the protected content. Nothing in the five protected worktrees changed.

## 1. What the two digests actually are

| Digest | Object hashed | Produced by |
| --- | --- | --- |
| `460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095` | the **bytes of the JSON file** the accepted recorder prints | `docs/evidence/wp04c2p1-baseline-20261207/raw/preservation-recorder.py.txt` |
| `f07ceb4c0ae28809e98973b3aba15ac6d1e6d4cec9ba973a6dab2b31cd1af5b6` | an **inner aggregate field** (`fingerprint_canonical`) computed by a *different* implementation | `docs/evidence/wp04c2p5b-20261208/raw/preservation-recorder.py.txt` |

They were never the same quantity, so comparing them was never a like-for-like test.
This is the whole of the discrepancy.

## 2. The two recorders differ in every command that feeds the digest

| Measurement | Accepted recorder (the one `460725ca…` came from) | P5b re-implementation |
| --- | --- | --- |
| status | `status --porcelain=v1 -z --untracked-files=all` | `status --porcelain` |
| working diff | `diff --binary --no-ext-diff` | `diff` |
| index diff | `diff --cached --binary --no-ext-diff` | `diff --cached` |
| untracked serialisation | `path \0 <lstat mode> \0 sha256(content-or-link-target) \n` | `path \0 ("file"|"link") \0 raw content \0` |
| untracked ordering | git `ls-files` order | `sorted()` |
| outer encoding | `json.dumps(..., indent=2)` only | nested `{fingerprint_canonical, fingerprint_pretty, snapshot}` |
| digest reported | sha256 of the printed file | sha256 of a *sub*-aggregate inside it |

Consequence: even with byte-identical protected content the two implementations cannot
agree, because `status --porcelain` without `-z --untracked-files=all` and
`diff` without `--binary --no-ext-diff` are different byte streams by construction.

## 3. The reconciliation actually performed

The accepted recorder was executed **verbatim** from its committed evidence file
(`preservation-recorder.py.txt`, sha256
`70cf9c3a803ca072bdc4b3af9b3905364e51142d30d281b879e077614162df60`) after all six P5b
commits:

```
$ python3 docs/evidence/wp04c2p1-baseline-20261207/raw/preservation-recorder.py.txt \
    > preservation-accepted-recorder-now.json          # exit=0
$ sha256sum preservation-accepted-recorder-now.json
460725ca4afd00145ad238837cc837969e473e35954daf7894db509dc69b7095
$ cmp preservation-accepted-recorder-now.json wp04c2p5-20261208/raw/preservation-post-commit.json
IDENTICAL
```

Three independent checks, all satisfied:

1. the digest reproduced is exactly the accepted baseline, not a re-interpretation of it;
2. the file is byte-identical to the accepted P5 **post-commit** artifact;
3. it is also byte-identical to the accepted P5 **after-cleanup** artifact (both P5
   artifacts share the digest — `sha256sum` on the two committed files returns
   `460725ca…` for each).

## 4. Distinguishing the five required categories

| Category | Finding |
| --- | --- |
| **Changed protected content** | **NONE.** Every per-worktree field — `head`, `tree`, `status_sha256`, `working_diff_sha256`, `index_diff_sha256`, `untracked_path_mode_content_sha256`, `untracked_files` — matches the accepted P5 capture exactly, for all five worktrees. |
| **Recorder implementation / serialization difference** | **THE WHOLE DISCREPANCY.** §2. |
| **Missing historical evidence** | P5b never captured an accepted-recorder artifact at all: its `preservation-*.json` files are the re-implementation's schema, so no comparable artifact existed on disk. That gap is closed by `preservation-accepted-recorder-now.json`. |
| **Actual P5b preservation behaviour** | **Non-interfering.** The accepted recorder, run after P5b completed, returns the accepted baseline byte for byte. P5b only ever ran read-only git commands against those worktrees. |
| **Deviation from the mandatory stop condition** | **One, and it is disclosed.** The P5b package stated the discrepancy as an unresolved limitation (§T.2/§R.8) instead of stopping for owner disposition, and it added an inference — "four of five worktrees carry uncommitted content that changed after the P5 commit" — that this reconciliation **disproves**. That inference is withdrawn in the V1 README §B; the correct statement is that the re-implementation's flags, not the worktrees, produced the different bytes. |

## 5. Chronology

| Point | Measurement | Digest |
| --- | --- | --- |
| accepted P5, after cleanup | accepted recorder | `460725ca…` (committed artifact) |
| accepted P5, post commit | accepted recorder | `460725ca…` (committed artifact) |
| P5b before/after/post (own recorder) | re-implementation | `f07ceb4c…` (not comparable) |
| **P5-V1, after all six P5b commits** | **accepted recorder** | **`460725ca…` — byte-identical** |

No protected worktree was modified, reset, restored, stashed or cleaned at any point of
this measurement; the recorder sets `GIT_OPTIONAL_LOCKS=0` and issues only `rev-parse`,
`status`, `diff`, `ls-files` and file reads.
