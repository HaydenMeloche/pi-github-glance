# Local Git prototype (`repo_glance`)

This tool was tested but never released. The extension uses GitHub tools only.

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
