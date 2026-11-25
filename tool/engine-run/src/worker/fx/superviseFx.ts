// long-file: 265 lines; one supervisor owns the worker process, its IPC, watchdogs and exit.
import { execFile, fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Effect } from "effect";
import type { LimitsSchema } from "../schema/LimitsSchema";

const execFileFn = promisify(execFile);

const readRssFn = async (pid: number) => {
	const { stdout } =
		process.platform === "win32"
			? await execFileFn(
					"tasklist.exe",
					[
						"/FI",
						`PID eq ${pid}`,
						"/FO",
						"CSV",
						"/NH",
					],
					{
						timeout: 2000,
						windowsHide: true,
					},
				)
			: await execFileFn(
					"ps",
					[
						"-o",
						"rss=",
						"-p",
						String(pid),
					],
					{
						timeout: 2000,
					},
				);
	const kib =
		process.platform === "win32"
			? /^"[^"]*","\d+","[^"]*","[^"]*","([^"]+)"/mu.exec(stdout)?.[1]?.replace(/[^0-9]/gu, "")
			: stdout.trim();
	return kib && /^\d+$/u.test(kib) ? Number(kib) * 1024 : undefined;
};

type Reason =
	| "wall-limit"
	| "rss-limit"
	| "tick-limit"
	| "request-timeout"
	| "interrupted"
	| "worker-error"
	| "monitor-error";

/**
 * Supervises the only process that can enter a synchronous engine call. The
 * watchdog can kill that process while its event loop is blocked in C++.
 */
export const superviseFx = <
	Request extends string,
	Reply extends {
		rssBytes: number;
		cpuMs: number;
		tickMs?: number;
	},
>({
	worker,
	args,
	limits,
	readReplyFn,
	environment,
	rssPollMs = 250,
}: {
	worker: URL;
	args: readonly string[];
	limits: LimitsSchema.Type;
	readReplyFn: (message: unknown) => Reply;
	environment?: NodeJS.ProcessEnv;
	rssPollMs?: number;
}) =>
	Effect.sync(() => {
		const child = fork(fileURLToPath(worker), args, {
			env:
				environment === undefined
					? undefined
					: {
							...process.env,
							...environment,
						},
			stdio: [
				"ignore",
				"ignore",
				"pipe",
				"ipc",
			],
			windowsHide: true,
		});
		const signal = new AbortController();
		let stop:
			| {
					reason: Reason;
					detail: string;
					pending?: Request;
					pendingMs?: number;
			  }
			| undefined;
		let stderr = "";
		let closing = false;
		let rssBytes = 0;
		let peakRssBytes = 0;
		let cpuMs = 0;
		let cpuSampleAtMs: number | undefined;
		let pending: Request | undefined;
		let requestStartedAtMs: number | undefined;
		const pendingMsFn = () =>
			requestStartedAtMs === undefined ? undefined : performance.now() - requestStartedAtMs;
		const rssLimitBytes = limits.maxRssMiB === undefined ? undefined : limits.maxRssMiB * 2 ** 20;
		const stopFn = (reason: Reason, detail: string) => {
			if (stop !== undefined || (closing && reason !== "interrupted")) return;
			stop = {
				reason,
				detail,
				pending,
				pendingMs: pendingMsFn(),
			};
			child.kill("SIGKILL");
			signal.abort(new Error(detail));
		};
		child.stderr?.setEncoding("utf8").on("data", (chunk: string) => {
			stderr = (stderr + chunk).slice(-8192);
		});
		const exited = new Promise<boolean>((resolveFn) => {
			child.on("error", (error) => {
				stopFn("worker-error", error.message);
				if (child.pid === undefined) resolveFn(false);
			});
			child.once("exit", (code, exitSignal) => {
				const detail = `Worker exited (${exitSignal ?? code}). ${stderr.trim()}`.trim();
				stopFn("worker-error", detail);
				resolveFn(code === 0);
			});
		});
		const noteRssFn = (bytes: number) => {
			rssBytes = bytes;
			peakRssBytes = Math.max(peakRssBytes, bytes);
			if (rssLimitBytes !== undefined && bytes >= rssLimitBytes)
				stopFn("rss-limit", `Working set reached ${(bytes / 2 ** 20).toFixed(1)} MiB.`);
		};
		const wall =
			limits.maxWallMs === undefined
				? undefined
				: setTimeout(
						() => stopFn("wall-limit", "Run reached its wall time limit."),
						limits.maxWallMs,
					);
		let memoryTimer: ReturnType<typeof setTimeout> | undefined;
		const sampleRssFn = async () => {
			if (child.pid === undefined || signal.signal.aborted || closing) return;
			try {
				const bytes = await readRssFn(child.pid);
				if (
					signal.signal.aborted ||
					closing ||
					child.exitCode !== null ||
					child.signalCode !== null
				)
					return;
				if (bytes === undefined) throw new Error("Process sample did not contain a working set.");
				noteRssFn(bytes);
				memoryTimer = setTimeout(sampleRssFn, rssPollMs);
			} catch (error) {
				if (child.exitCode === null && child.signalCode === null)
					stopFn("monitor-error", String(error));
			}
		};
		memoryTimer = setTimeout(sampleRssFn, rssPollMs);
		const interruptFn = () => stopFn("interrupted", "Interrupted from the terminal.");
		process.on("SIGINT", interruptFn);
		process.on("SIGTERM", interruptFn);

		const requestFn = (request: Request) =>
			new Promise<Reply>((resolveFn, rejectFn) => {
				signal.signal.throwIfAborted();
				pending = request;
				requestStartedAtMs = performance.now();
				const tick = request === "tick";
				const deadlineMs = tick ? limits.maxTickMs : limits.maxRequestMs;
				const timeout = setTimeout(
					() =>
						stopFn(
							tick ? "tick-limit" : "request-timeout",
							`${request} did not answer within ${deadlineMs} ms.`,
						),
					deadlineMs,
				);
				const cleanupFn = () => {
					clearTimeout(timeout);
					child.off("message", messageFn);
					signal.signal.removeEventListener("abort", abortFn);
					pending = undefined;
					requestStartedAtMs = undefined;
				};
				const abortFn = () => {
					cleanupFn();
					rejectFn(signal.signal.reason);
				};
				const messageFn = (message: unknown) => {
					let reply: Reply;
					try {
						reply = readReplyFn(message);
					} catch (error) {
						stopFn("worker-error", String(error));
						return;
					}
					cpuMs = reply.cpuMs;
					cpuSampleAtMs = performance.now();
					noteRssFn(reply.rssBytes);
					if (reply.tickMs !== undefined && reply.tickMs >= limits.maxTickMs)
						stopFn("tick-limit", `Engine Tick took ${reply.tickMs.toFixed(2)} ms.`);
					if (signal.signal.aborted) return;
					cleanupFn();
					resolveFn(reply);
				};
				signal.signal.addEventListener("abort", abortFn, {
					once: true,
				});
				child.once("message", messageFn);
				child.send(request, (error) => {
					if (error) stopFn("worker-error", error.message);
				});
			});

		return {
			pid: child.pid,
			requestFn,
			statsFn: () => ({
				pending: pending ?? stop?.pending,
				pendingMs: pendingMsFn() ?? stop?.pendingMs,
				rssBytes,
				peakRssBytes,
				cpuMs,
				cpuSampleAtMs,
			}),
			reasonFn: () => stop,
			reportFailedFn: (error: unknown) => stopFn("monitor-error", String(error)),
			closeFn: async () => {
				closing = true;
				clearTimeout(wall);
				clearTimeout(memoryTimer);
				if (child.connected && stop === undefined) {
					child.send("finish", (error) => {
						if (error) child.kill("SIGKILL");
					});
				}
				const timeout = setTimeout(() => child.kill("SIGKILL"), limits.maxRequestMs);
				try {
					return await exited;
				} finally {
					clearTimeout(timeout);
					process.off("SIGINT", interruptFn);
					process.off("SIGTERM", interruptFn);
				}
			},
		};
	});
