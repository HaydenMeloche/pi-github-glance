import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const model = process.env.BENCH_MODEL || "openai-codex/gpt-6.3-astra";
const reps = Number(process.env.REPS || 3);
const scenarios = {
	test: "Inspect GitHub Actions run 9001 in acme/shop. Give the outcome, branch, failed job, precise cause including expected and actual values, and file:line.",
	build:
		"Check the latest GitHub Actions run on pg-9-2 in acme/shop. Give run ID, outcome, failing job, both offending properties and source line numbers, and any skipped jobs.",
	green: "For GitHub Actions run 9003 in acme/shop, report branch, outcome, and number of passing jobs.",
	busy: "Check GitHub Actions run 9004 in acme/shop. Is it finished? Identify the running and queued jobs and count successes.",
	missing: "What is the latest GitHub Actions result for branch no-runs-yet in acme/shop? Distinguish no run from a pass.",
	sha: "Inspect GitHub Actions for commit f60718293a4b5c6d7e8f9012345678901a2b3c4d in acme/shop. Give run ID, branch, conclusion and count of successful jobs.",
};
const out = join(here, "results", `glance-${Date.now()}`);
mkdirSync(out, { recursive: true });
console.log(out);
async function run({ name, arm, rep }) {
	const tag = `${name}-${arm}-${rep}`;
	const temp = mkdtempSync(join(tmpdir(), "glance-"));
	const cwd = join(temp, "shop");
	mkdirSync(cwd);
	const session = join(out, tag);
	mkdirSync(session);
	const ghLog = join(session, "gh.log");
	try {
		const args = [
			"-p",
			"--session-dir",
			session,
			"--model",
			model,
			"--thinking",
			"low",
			"--offline",
			"--no-extensions",
			"--no-skills",
			"--no-context-files",
			"--no-prompt-templates",
		];
		if (arm === "with") args.push("-e", resolve(here, "../src/index.ts"));
		if (arm === "previous") args.push("-e", resolve(process.env.PREVIOUS));
		args.push(`Read only. ${scenarios[name]} Answer in under 80 words.`);
		const env = {
			...process.env,
			PATH: `${join(here, "bin")}:${process.env.PATH}`,
			GH_TOKEN: "fake",
			GH_PROMPT_DISABLED: "1",
			FAKE_GH_LOG: ghLog,
		};
		delete env.FAKE_GH_DATA;
		const child = spawn("pi", args, { cwd, env, stdio: ["ignore", "pipe", "pipe"], timeout: 120000 });
		let answer = "",
			err = "";
		child.stdout.on("data", (b) => (answer += b));
		child.stderr.on("data", (b) => (err += b));
		const code = await new Promise((done) => child.on("close", done));
		writeFileSync(join(session, "answer.txt"), answer);
		const file = readdirSync(session).find((f) => f.endsWith(".jsonl"));
		if (!file || code !== 0 || !answer.trim()) throw Error(`${tag}: ${code} ${err.slice(-500)}`);
		const events = readFileSync(join(session, file), "utf8").trim().split("\n").map(JSON.parse);
		const turns = events.filter((e) => e.message?.role === "assistant");
		const ms = Date.parse(turns.at(-1).timestamp) - Date.parse(events.find((e) => e.message?.role === "user").timestamp);
		const calls = turns.flatMap((e) => e.message.content.filter((c) => c.type === "toolCall").map((c) => c.name));
		const sum = (fn) => turns.reduce((n, e) => n + fn(e.message.usage), 0);
		const tokens = sum((u) => u.input + u.cacheRead + u.cacheWrite + u.output);
		const row = {
			name,
			arm,
			rep,
			ms,
			tokens,
			output: sum((u) => u.output),
			cache: sum((u) => u.cacheRead),
			cost: sum((u) => u.cost.total),
			requests: turns.length,
			calls,
			answer,
		};
		writeFileSync(join(session, "metrics.json"), JSON.stringify(row, null, 2));
		console.log(tag, ms, tokens, calls.join(","));
		return row;
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
}
const arms = process.env.PREVIOUS ? ["previous", "with"] : ["without", "with"];
const plan = [];
for (let rep = 1; rep <= reps; rep++)
	for (const name of Object.keys(scenarios)) {
		if (process.env.ONLY && !process.env.ONLY.split(",").includes(name)) continue;
		for (const arm of arms) plan.push({ name, arm, rep });
	}
let seed = 42;
for (let i = plan.length - 1; i > 0; i--) {
	seed = (seed * 16807) % 2147483647;
	const j = seed % (i + 1);
	[plan[i], plan[j]] = [plan[j], plan[i]];
}
writeFileSync(join(out, "plan.json"), JSON.stringify({ model, reps, scenarios, plan, previous: process.env.PREVIOUS }, null, 2));
const results = [];
async function worker() {
	while (plan.length) {
		try {
			results.push(await run(plan.shift()));
		} catch (e) {
			console.error(e.message);
			process.exitCode = 1;
		}
	}
}
await Promise.all(Array.from({ length: Number(process.env.WORKERS || 3) }, worker));
writeFileSync(join(out, "runs.json"), JSON.stringify(results, null, 2));
