import assert from "node:assert/strict";
import { test } from "node:test";
import { ciGlance } from "./ci.ts";
import type { Gh } from "./github.ts";

const ref = { owner: "acme", repo: "app" };
const run = {
	workflowName: "CI",
	headBranch: "main",
	headSha: "abcdef123",
	url: "https://github.com/acme/app/actions/runs/42",
	status: "in_progress",
	conclusion: "",
};

test("ciGlance selects one matching run and limits logs to three failed jobs", async () => {
	const jobs = [1, 2, 3, 4].map((id) => ({
		databaseId: id,
		name: `test${id}`,
		status: "completed",
		conclusion: "failure",
		url: `${run.url}/job/${id}`,
		steps: [{ name: "Run tests", conclusion: "failure" }],
	}));
	const calls: string[][] = [];
	const gh: Gh = async (args) => {
		calls.push(args);
		if (args[1] === "list") return '[{"databaseId":42}]';
		if (args[1] === "view")
			return JSON.stringify({
				...run,
				jobs: [...jobs, { name: "build", status: "queued" }, { name: "deploy", status: "completed", conclusion: "skipped" }],
			});
		return "2026-01-01T00:00:00Z FAILED assertion\ncleanup noise";
	};
	const out = await ciGlance(ref, { branch: "main", commit: run.headSha, workflow: "CI" }, gh);
	assert.deepEqual(calls[0].slice(-6), ["--branch", "main", "--commit", run.headSha, "--workflow", "CI"]);
	assert.deepEqual(calls[1].slice(0, 5), ["run", "view", "42", "-R", "acme/app"]);
	assert.deepEqual(
		calls.slice(2).map((args) => args[1]),
		[1, 2, 3].map((id) => `repos/acme/app/actions/jobs/${id}/logs`),
	);
	assert.match(out, /4 failure, 1 queued, 1 skipped/);
	assert.match(out, /build \(queued\)/);
	assert.match(out, /⊘ deploy \(skipped\)/);
	assert.match(out, /test4 \(failure\) · Run tests/);
	assert.match(out, /FAILED assertion/);
	assert.doesNotMatch(out, /cleanup noise|2026-01-01/);
});

test("ciGlance distinguishes missing runs, jobs and unavailable logs", async () => {
	assert.match(await ciGlance(ref, {}, async () => "[]"), /not a pass/);
	const gh: Gh = async (args) => {
		if (args[1] === "view")
			return JSON.stringify({ ...run, jobs: args[2] === "42" ? [] : [{ databaseId: 7, name: "test", conclusion: "failure" }] });
		throw new Error("expired");
	};
	assert.match(await ciGlance(ref, { runId: 42 }, gh), /No jobs reported/);
	assert.match(await ciGlance(ref, { runId: 43 }, gh), /couldn't fetch the log: expired/);
	await assert.rejects(ciGlance(ref, { runId: 42, branch: "main" }, gh), /not both/);
});
