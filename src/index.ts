import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { ciGlance } from "./ci.ts";
import { repoFromCwd, runGh } from "./github.ts";
import { parseRef, prGlance } from "./pr.ts";

export default function (pi: ExtensionAPI) {
	pi.registerTool({
		name: "ci_glance",
		label: "CI glance",
		description: "Summarize one GitHub Actions run by ID or the latest matching run, with job counts, failed steps and log excerpts. Read-only. Use pr_glance for all checks on a PR.",
		promptSnippet: "Inspect a GitHub Actions run and failed job logs without a PR",
		parameters: Type.Object({
			repo: Type.Optional(Type.String({ pattern: "^[\\w.-]+/[\\w.-]+$", description: "owner/repo (defaults to the current GitHub origin)" })),
			runId: Type.Optional(Type.Integer({ minimum: 1, description: "Run ID instead of filters" })),
			branch: Type.Optional(Type.String()),
			commit: Type.Optional(Type.String({ description: "Full commit SHA" })),
			workflow: Type.Optional(Type.String({ description: "Workflow name, ID or file name" })),
		}),
		async execute(_id, { repo, ...selection }, signal, _onUpdate, ctx) {
			const parts = repo?.split("/");
			const ref = parts ? { owner: parts[0], repo: parts[1] } : await repoFromCwd(ctx.cwd, signal);
			if (!ref) throw new Error("No GitHub origin found. Specify repo as owner/repo.");
			const text = await ciGlance(ref, selection, runGh, signal);
			return { content: [{ type: "text", text }], details: { ref, ...selection } };
		},
	});

	pi.registerTool({
		name: "pr_glance",
		label: "PR glance",
		description:
			"Summarize a GitHub pull request in one call: state, merge readiness, review decision, failing checks with the tail of each failed job log, unresolved review threads with file:line, human reviews and comments, and Codex/Cursor Bugbot status. Read-only; uses the gh CLI's login.",
		promptSnippet: "Summarize a GitHub PR: checks with failed logs, unresolved threads, reviews, bot status",
		promptGuidelines: [
			"Use pr_glance instead of chaining gh pr view, gh pr checks, gh run view and gh api calls when checking a PR's state, CI failures or review feedback.",
			"Don't call pr_glance repeatedly to wait for CI after a push. Wait for the checks to finish first, with a background watcher if one is available or `gh pr checks <pr> --watch --fail-fast` (exits on the first failure or when all pass), then call pr_glance once for the result.",
		],
		parameters: Type.Object({
			pr: Type.String({ description: "PR URL, owner/repo#123, or repo#123 / 123 (repo taken from the current directory's git remote)" }),
		}),
		async execute(_id, params, signal, _onUpdate, ctx) {
			const ref = parseRef(params.pr, await repoFromCwd(ctx.cwd, signal));
			const text = await prGlance(ref, runGh, signal);
			return { content: [{ type: "text", text }], details: { ref } };
		},
	});
}
