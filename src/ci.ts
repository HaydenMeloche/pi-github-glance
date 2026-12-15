import { failedLog, type Gh, MAX_JOB_LOGS, type Repo, runGh } from "./github.ts";

type Selection = { runId?: number; branch?: string; commit?: string; workflow?: string };
type Job = {
	databaseId: number;
	name: string;
	url: string;
	status: string;
	conclusion: string;
	steps: { name: string; conclusion: string }[];
};

export async function ciGlance(ref: Repo, selection: Selection, gh: Gh = runGh, signal?: AbortSignal) {
	const repo = `${ref.owner}/${ref.repo}`;
	const { branch, commit, workflow } = selection;
	let id = selection.runId;
	if (id !== undefined && (branch || commit || workflow)) throw new Error("Use runId or filters, not both.");
	if (id === undefined) {
		const args = ["run", "list", "-R", repo, "--limit", "1", "--json", "databaseId"];
		if (branch) args.push("--branch", branch);
		if (commit) args.push("--commit", commit);
		if (workflow) args.push("--workflow", workflow);
		const [run] = JSON.parse(await gh(args, signal));
		if (!run) return `${repo}: no matching workflow runs found. This is not a pass.`;
		id = run.databaseId;
	}
	const fields = "workflowName,headBranch,headSha,status,conclusion,url,jobs";
	const run = JSON.parse(await gh(["run", "view", String(id), "-R", repo, "--json", fields], signal));
	const jobs: Job[] = run.jobs ?? [];
	const out = [
		`${repo}: ${run.workflowName || "workflow"} #${id} · ${run.headBranch} @ ${run.headSha.slice(0, 7)} · ${run.conclusion || run.status}`,
		run.url,
	];
	if (!jobs.length) return [...out, "No jobs reported for this run."].join("\n");
	const failed: Job[] = [];
	const counts = new Map<string, number>();
	const pending: string[] = [];
	for (const job of jobs) {
		const state = job.conclusion || job.status;
		counts.set(state, (counts.get(state) ?? 0) + 1);
		if (["failure", "timed_out", "startup_failure"].includes(state)) failed.push(job);
		else if (job.status !== "completed") pending.push(`  … ${job.name} (${state})`);
	}
	out.push(`jobs: ${Array.from(counts, ([state, n]) => `${n} ${state}`).join(", ")}`, ...pending);
	const logs = await Promise.all(failed.slice(0, MAX_JOB_LOGS).map((j) => failedLog(gh, ref, j.databaseId, signal)));
	for (const [i, job] of failed.entries()) {
		const step = job.steps?.find((s) => s.conclusion === "failure");
		out.push(`  ✗ ${job.name} (${job.conclusion})${step ? ` · ${step.name}` : ""} ${job.url}`, ...(logs[i] ?? []));
	}
	if (failed.length > logs.length) out.push(`  (logs shown for the first ${logs.length} failed jobs)`);
	for (const job of jobs) {
		if (job.conclusion === "skipped") out.push(`  ⊘ ${job.name} (skipped)`);
	}
	return out.join("\n");
}
