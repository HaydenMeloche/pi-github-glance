import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

export type Repo = { owner: string; repo: string };
export type Gh = (args: string[], signal?: AbortSignal) => Promise<string>;

export const runGh: Gh = async (args, signal) => {
	const { stdout } = await exec("gh", args, { maxBuffer: 32 * 1024 * 1024, signal, timeout: 60_000 });
	return stdout;
};

const LOG_LINES = 30;
const LOG_CONTEXT = 3;
export const MAX_JOB_LOGS = 3;

export async function repoFromCwd(cwd: string, signal?: AbortSignal) {
	try {
		const { stdout: url } = await exec("git", ["remote", "get-url", "origin"], { cwd, signal });
		const m = url.trim().match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/);
		return m ? { owner: m[1], repo: m[2] } : undefined;
	} catch {
		return undefined;
	}
}

export async function failedLog(gh: Gh, ref: Repo, jobId: number, signal?: AbortSignal) {
	try {
		const raw = await gh(["api", `repos/${ref.owner}/${ref.repo}/actions/jobs/${jobId}/logs`, "--allow-escape-sequences"], signal);
		const lines = raw
			.split("\n")
			.map((l) => l.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z ?/, "").replace(/\x1b\[[0-9;]*m/g, ""))
			.filter((l) => l.trim() && !/^##\[(group|endgroup|start-action|end-action)/.test(l) && !/^Post job cleanup/.test(l));
		const isError = (l: string) => /##\[error\]|\[ERROR\]|\berror\b|\bFAIL(ED|URE)?\b|Traceback|panic:/i.test(l);
		let end = lines.length;
		for (let i = lines.length - 1; i >= 0; i--) {
			if (isError(lines[i])) {
				end = i + 1;
				break;
			}
		}
		const window = Math.max(0, end - LOG_LINES);
		const firstError = lines.slice(window, end).findIndex(isError);
		const start = firstError >= 0 ? Math.max(window, window + firstError - LOG_CONTEXT) : window;
		return lines.slice(start, end).map((l) => `      ${l.slice(0, 240)}`);
	} catch (e: any) {
		return [`      (couldn't fetch the log: ${String(e?.message ?? e).split("\n")[0]})`];
	}
}
