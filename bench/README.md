# Benchmarks

| Tool | Comparison | Time to answer | Total tokens |
|---|---|---:|---:|
| [`pr_glance`](pr.md) | 48 sessions, 0.1.1 vs Pi built-ins | −29% median | −26% median |
| [`ci_glance`](ci.md) | 36 sessions, 0.2.0 vs 0.1.1 | −13.9% mean | −8.6% mean |

Both benchmarks measure complete answers using the same [mock GitHub CLI](fake-gh.mjs) and [fixtures](scenarios.json). The models, questions and baselines differ, so compare each tool with its own baseline. The CI token estimate includes the possibility of no saving.

Each report includes the prompts, methodology, limitations and rerun instructions. GitHub requests are simulated, but rerunning the benchmarks uses real model calls.

## Earlier experiments

[Local Git prototype](repo.md): why `repo_glance` was dropped after testing direct and Codemode-only access.
