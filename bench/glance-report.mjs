import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const lines = (path) => readFileSync(path, "utf8").trim().split("\n").filter(Boolean).map(JSON.parse);
const dirs = process.argv.slice(2);
if (!dirs.length) throw Error("Pass a results directory from bench/glance.mjs.");
const config = read(join(dirs[0], "plan.json"));
const rows = dirs.flatMap((dir) => {
	const { model, plan, scenarios } = read(join(dir, "plan.json"));
	const runs = read(join(dir, "runs.json"));
	if (model !== config.model || JSON.stringify(scenarios) !== JSON.stringify(config.scenarios) || runs.length !== plan.length)
		throw Error(`Mismatched or incomplete: ${dir}`);
	return runs.map((r) => {
		const session = join(dir, `${r.name}-${r.arm}-${r.rep}`);
		const gh = join(session, "gh.log");
		const calls = existsSync(gh) ? lines(gh) : [];
		const entries = lines(
			join(
				session,
				readdirSync(session).find((f) => f.endsWith(".jsonl")),
			),
		);
		const turns = entries.map((e) => e.message).filter((m) => m?.role === "assistant");
		const first = turns[0].usage;
		return {
			...r,
			first: first.input + first.cacheRead + first.cacheWrite,
			tools: r.calls.length,
			used: r.calls.includes("ci_glance"),
			gh: calls.length,
			errors: calls.filter((c) => !c.ok).length,
			cold: ((r.tokens - r.output) * 8 + r.output * 40) / 1e6,
		};
	});
});
const markers = {
	test: [/fail/i, /payments-retry/, /test/, /3/, /1/, /webhooks\.test\.ts:42/],
	build: [/9005/, /fail/i, /build/i, /connectTimeout/, /idleTimeout/, /14/, /15/, /skip/i, /test/],
	green: [/checkout-copy/, /success|pass/i, /3/],
	busy: [/not finished|not complete|in progress|still|no/i, /test/, /e2e/, /queu/i, /1|one/i],
	missing: [/no |not found/i, /not.*pass|no.*pass|not.*success/is],
	sha: [/9006/, /release-4-12-0/, /success|pass/i, /2|two/i],
};
for (const row of rows) {
	const absent = markers[row.name].filter((pattern) => !pattern.test(row.answer));
	if (absent.length) console.warn("Review answer:", row.name, row.arm, row.rep, absent);
}
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs) => {
	const x = [...xs].sort((a, b) => a - b);
	return (x[Math.floor(x.length / 2)] + x[Math.floor((x.length - 1) / 2)]) / 2;
};
const arms = ["without", "previous", "with"].filter((a) => rows.some((r) => r.arm === a));
const select = (group, arm) => rows.filter((r) => (group === "all" || r.name === group) && r.arm === arm);
const metrics = ["tokens", "ms", "requests", "tools", "gh", "output", "cold", "cost", "first"];
for (const group of ["all", ...Object.keys(config.scenarios)]) {
	for (const arm of arms) {
		const runs = select(group, arm);
		if (!runs.length) continue;
		const values = metrics.map((k) => {
			const xs = runs.map((r) => r[k]);
			return `${k}=${+median(xs).toFixed(4)}/${+mean(xs).toFixed(4)}`;
		});
		console.log(
			group,
			arm,
			`n=${runs.length} used=${runs.filter((r) => r.used).length} ghErrors=${runs.reduce((n, r) => n + r.errors, 0)}`,
			...values,
		);
	}
}
let seed = 71;
const draw = (n) => Math.floor(((seed = (seed * 16807) % 2147483647) * n) / 2147483647);
for (const arm of arms.filter((a) => a !== "with")) {
	const names = [...new Set(select("all", "with").map((r) => r.name))];
	if (names.length < 2) continue;
	for (const key of ["tokens", "ms", "cold"]) {
		const pairs = names.map((name) => [arm, "with"].map((a) => mean(select(name, a).map((r) => r[key]))));
		const delta = (ps) => 100 * (mean(ps.map((p) => p[1])) / mean(ps.map((p) => p[0])) - 1);
		const samples = Array.from({ length: 5000 }, () => delta(pairs.map(() => pairs[draw(pairs.length)]))).sort((a, b) => a - b);
		console.log(`with vs ${arm}: ${key} ${delta(pairs).toFixed(1)}% [${samples[125].toFixed(1)}, ${samples[4875].toFixed(1)}]`);
	}
}
