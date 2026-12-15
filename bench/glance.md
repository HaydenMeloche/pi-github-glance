# GitHub Actions benchmark

## 0.2.0 vs 0.1.1

In 36 sessions, adding `ci_glance` reduced mean answer time by 13.9% (95% bootstrap interval −17.4% to −10.0%). Mean tokens fell 8.6%, but the interval (−19.7% to +2.1%) includes no change. The model chose `ci_glance` in 18/18 sessions where it was available. All answers contained the expected markers and no fake CLI call failed. Marker checks are not semantic grading.

| Mean per answer | 0.1.1 | 0.2.0 |
|---|---:|---:|
| Active seconds | 6.92 | 5.96 |
| Total tokens | 5,493 | 5,018 |
| First-request input tokens | 2,040 | 2,183 |
| Generated tokens | 153 | 103 |
| Model requests | 2.33 | 2.17 |
| Tool calls | 1.33 | 1.17 |
| GitHub CLI calls | 1.67 | 1.83 |
| Estimated cold cost | $0.0488 | $0.0434 |

### Mean tokens / seconds by question

| Question | 0.1.1 | 0.2.0 |
|---|---:|---:|
| Test failure | 5566 / 6.36 | 4690 / 5.43 |
| Build failure and skipped job | 7814 / 10.00 | 7292 / 8.56 |
| Passing run | 4283 / 5.59 | 4489 / 5.12 |
| Running and queued jobs | 4376 / 6.27 | 4540 / 5.39 |
| No matching run | 4219 / 5.21 | 4484 / 4.88 |
| Lookup by commit SHA | 6699 / 8.08 | 4613 / 6.36 |

Lookup by commit SHA saved the most because it took one agent tool call instead of two. Passing, pending and missing runs cost more tokens: the new tool adds about 143 tokens to the initial request. The build case still needed a Bash follow-up because the summary counts skipped jobs but doesn't name them. Fewer agent tool calls don't necessarily mean fewer GitHub requests.

## Method

On 2026-12-15, [the runner](glance.mjs) asked `openai-codex/gpt-6.3-astra` (low thinking, Pi 1.10.0) six questions three times each per version. Each of the 36 fresh sessions had an 80-word answer limit. No prompt required a particular tool. The [0.1.1 checkout](https://github.com/HaydenMeloche/pi-pr-glance/tree/9a2e3eba88d33adc3ad66f68ddb81069b44a7680) registered only `pr_glance`; 0.2.0 registered both `pr_glance` and `ci_glance`. Both versions had Bash and the same [fake GitHub CLI](fake-gh.mjs) with [fixed runs and logs](scenarios.json). Extension discovery, skills, context files and prompt templates were disabled. Four workers ran the two configurations interleaved in a seeded shuffle. GitHub network latency isn't measured. Model latency and cache hits can vary.

[The report](glance-report.mjs) counts input, cache reads, cache writes and output across **all** requests. Active time runs from the first user message to the final assistant message, excluding Pi startup. Cold cost estimates use $8/M input and $40/M output, treating cache reads and writes as regular input. The `cost` column uses Pi's usage estimates with caching; neither is a bill. Percentage changes compare arithmetic means, weighting the scenarios equally. Intervals are the 2.5th and 97.5th percentiles from 5,000 paired resamples of scenarios, not individual sessions. With only six cases they are descriptive, not a prediction for every repository.

## Reproduce

Install the development dependencies in this checkout and the previous checkout. The script requires Node, Pi with model access, and `jq`. The fake CLI removes GitHub traffic, **not** model usage. From the repository root:

```sh
PREVIOUS=/path/to/previous/src/index.ts WORKERS=4 node bench/glance.mjs
node bench/glance-report.mjs bench/results/glance-<timestamp>
```

Omit `PREVIOUS` to compare against Pi without the extension instead. Use `ONLY=build REPS=1` for a smoke test. The report prints median/mean pairs and flags missing answer markers. The ignored results directory contains each session, its answer and the fake CLI log.

## Earlier prototypes

The initial 108 sessions compared built-ins, 0.1.1 and a prototype that also exposed a local Git summary. That prototype was 15.4% faster than 0.1.1 across Git and Actions tasks, but mean tokens were nearly unchanged (−1.6%). These are **not** results for the two-tool configuration.

A follow-up isolated the local tool on eight Git questions with Codemode enabled. Three runs per question per configuration made 120 sessions. The three unhinted configurations were shuffled together; the two hinted controls ran separately. These historical results explain why the local tool and its harness were removed.

| Configuration | Used `repo_glance` | Mean tokens | Mean seconds | Generated tokens | First input tokens |
|---|---:|---:|---:|---:|---:|
| No local tool | — | 5,665 | 6.11 | 121 | 2,704 |
| Direct | 17/24 | 5,808 | 5.64 | 95 | 2,782 |
| Codemode only | 0/24 | 5,689 | 5.98 | 118 | 2,721 |
| Codemode with example | 24/24 | 5,736 | 5.32 | 85 | 2,725 |
| Bash with Git guidance | — | 5,715 | 6.40 | 112 | 2,743 |

All 120 sessions took two model requests and passed the answer-marker checks. The Bash guidance did not improve mean time (+4.8%, interval −4.3% to +14.8%). In all three unborn-branch sessions with that guidance a Git command failed because HEAD did not exist, but the agent still answered correctly from the status output. No other arm reported tool errors.

**Codemode exposure alone was not useful.** Astra chose Bash in 24/24 sessions when `repo_glance` was listed only inside Codemode. This included broad handoffs and two-worktree comparisons. The trace confirmed that the tool name was in the first model request but the tool was not directly active. An explicit positive control outside the scored runs successfully looked up the API and called it. The example in the system instruction changed adoption from 0/24 to 24/24.

The direct tool added about 78 tokens to the first request, Codemode-only added 17, and hinted Codemode added 21. These costs apply even to unrelated questions in the same configuration. On a Git question, the hint cut the average first assistant turn from 58 to 24 generated tokens. Mean time for that turn fell from 2.93 s to 2.22 s, while tool execution itself went from 29 ms to 53 ms. The time saving came mainly from generating a shorter invocation, not running Git faster. Bash already combined the required commands into one call in every unhinted baseline session.

Compared with omission, mean total tokens changed by +2.5% (95% interval +1.6% to +3.4%) for direct exposure, +0.4% (+0.1% to +0.7%) for Codemode alone, and +1.3% (+0.2% to +2.5%) for hinted Codemode. Corresponding mean time changes were −7.7% (−12.7% to −1.8%), −2.0% (−5.6% to +1.4%) and −12.9% (−19.9% to −6.9%). Even the hinted arm changed estimated cold cost by only −1.1% (−2.9% to +0.3%). The data do not establish a cost saving.

**Recommendation:** Don't register a local Git tool solely for token savings. Bash covered these requests in one model turn before the answer. If response time on frequent handoffs matters more, the Codemode version with a short invocation example is worth testing in a personal configuration. Its biggest time gain here was the 250-file case (7.46 s to 5.00 s); the multi-checkout case used more tokens (5,714 to 5,990). Neither result implies savings in longer coding sessions.

## Could GitHub MCP replace these tools?

The [official GitHub MCP server](https://github.com/github/github-mcp-server/blob/0395fa5ce3c0bf2c2cfd7be17ce562f2ac2565f1/README.md#L679-L737) covers much of the Actions workflow. `actions_list` can list runs and jobs, `actions_get` fetches a specific run, and `get_job_logs` accepts `run_id`, `failed_only: true`, `return_content: true` and `tail_lines`. If the run ID is known and only failed logs are needed, that can be one call. `ci_glance` combines selection, job counts, failed steps and error-focused excerpts in one model-facing call, using the existing `gh` login. The underlying CLI still makes multiple requests.

GitHub's remote tools do not see local staged changes, untracked files or linked worktrees. Local Git commands are the alternative for `repo_glance`. These benchmarks did **not** run an MCP server or establish a performance advantage over MCP.
