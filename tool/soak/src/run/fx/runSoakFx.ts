// long-file: 260 lines; one soak run owns its clocks, observation windows and final verification.
import assert from "node:assert/strict";
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Effect } from "effect";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { recordCpuFx } from "../../../../engine-run/src/profile/fx/recordCpuFx";
import { superviseFx } from "../../../../engine-run/src/worker/fx/superviseFx";
import { formatReportFn } from "../../report/fn/formatReportFn";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import { ReplySchema } from "../../worker/schema/ReplySchema";

type Request = "start" | "tick" | "sample" | "verify";
const latencyWindow = 1024;

/** Runs the fixed workload to its duration, then verifies its population and releases the Session. */
export const runSoakFx = ({
	scenario,
	scenarioFile,
	addon,
	output,
}: {
	scenario: ScenarioSchema.Type;
	scenarioFile: string;
	addon: string;
	output: string;
}) =>
	Effect.gen(function* () {
		const worker = yield* superviseFx<Request, ReplySchema.Type>({
			worker: new URL("../../worker.ts", import.meta.url),
			args: [
				scenarioFile,
				addon,
			],
			limits: scenario.limits,
			readReplyFn: (message) => ReplySchema.parse(message),
			rssPollMs: 1000,
		});
		return yield* Effect.promise(async () => {
			const constructedAt = performance.now();
			const progress = join(output, "progress.jsonl");
			const { durationMs, warmupMs, reportEveryMs } = scenario;
			const pulseTicks = Math.ceil(scenario.world.intervalMs / SimulationStepMs);
			let phase = "construct";
			let startedAt: number | undefined;
			let endedAt: number | undefined;
			let ticks = 0;
			let windowTicks = 0;
			let maxTickMs: number | undefined;
			const latencies: number[] = [];
			let world: ReplySchema.Type["world"];
			let sample: ReplySchema.Type["sample"];
			let lastPulseTick = 0;
			let warmRssBytes: number | undefined;
			let warmAtMs: number | undefined;
			let cpuBaseline:
				| {
						atMs: number;
						cpuMs: number;
				  }
				| undefined;
			let recording:
				| {
						file: string;
						stopFn: () => Promise<void>;
				  }
				| undefined;
			let profileFile: string | undefined;
			let profileError: string | undefined;
			let reason = "error";
			let detail: string | undefined;
			let lastReportAt = constructedAt;

			const reportDataFn = (kind: string, detail?: string, observedRssBytes?: number) => {
				const stats = worker.statsFn();
				const elapsedMs = (endedAt ?? performance.now()) - (startedAt ?? constructedAt);
				const { cpuMs, cpuSampleAtMs, peakRssBytes, pending, pendingMs } = stats;
				const rssBytes = observedRssBytes ?? stats.rssBytes;
				let cpuPercent: number | undefined;
				if (cpuSampleAtMs !== undefined) {
					if (cpuBaseline && cpuSampleAtMs > cpuBaseline.atMs)
						cpuPercent = (100 * (cpuMs - cpuBaseline.cpuMs)) / (cpuSampleAtMs - cpuBaseline.atMs);
					cpuBaseline = {
						cpuMs,
						atMs: cpuSampleAtMs,
					};
				}
				const ordered = latencies.toSorted((a, b) => a - b);
				const p95TickMs = ordered[Math.ceil(ordered.length * 0.95) - 1];
				const rssDeltaBytes = warmRssBytes === undefined ? undefined : rssBytes - warmRssBytes;
				return {
					kind,
					detail,
					phase,
					workerPid: worker.pid,
					pending,
					pendingMs,
					elapsedMs,
					ticks,
					simulatedMs: ticks * SimulationStepMs,
					world,
					witnessRevision: sample?.revision,
					p95TickMs,
					maxTickMs,
					latencySamples: ordered.length,
					rssBytes,
					peakRssBytes,
					heapUsedBytes: sample?.heapUsedBytes,
					externalBytes: sample?.externalBytes,
					warmAtMs,
					warmRssBytes,
					rssDeltaBytes,
					cpuMs,
					cpuPercent,
				};
			};
			const emitFn = (entry: ReturnType<typeof reportDataFn>) => {
				appendFileSync(progress, JSON.stringify(entry) + "\n");
				console.log(formatReportFn(entry));
				lastReportAt = performance.now();
				return entry;
			};

			let measured: ReturnType<typeof reportDataFn> | undefined;
			const sampleFn = async (duringRun: boolean) => {
				assert.ok(sample && startedAt !== undefined);
				const { sample: observed, rssBytes } = await worker.requestFn("sample");
				assert.ok(observed);
				assert.ok(observed.revision >= sample.revision, "The pulse witness revision must advance.");
				if (observed.revision > sample.revision) lastPulseTick = ticks;
				assert.ok(ticks - lastPulseTick < pulseTicks, "The witness missed its Interval pulse.");
				sample = observed;
				const elapsedMs = performance.now() - startedAt;
				if (
					duringRun &&
					warmRssBytes === undefined &&
					elapsedMs >= warmupMs &&
					elapsedMs < durationMs
				) {
					warmRssBytes = rssBytes;
					warmAtMs = elapsedMs;
					phase = "measure";
				}
				return rssBytes;
			};

			console.log(`Report ${output}`);
			const heartbeat = setInterval(() => {
				if (performance.now() - lastReportAt < reportEveryMs) return;
				try {
					emitFn(reportDataFn("heartbeat"));
				} catch (error) {
					worker.reportFailedFn(error);
				}
			}, reportEveryMs);
			try {
				emitFn(reportDataFn("start"));
				const ready = await worker.requestFn("start");
				assert.ok(ready.world && ready.sample);
				world = ready.world;
				sample = ready.sample;
				if (scenario.profile) {
					phase = "profile-start";
					emitFn(reportDataFn("profile-starting"));
					recording = await Effect.runPromise(recordCpuFx(output));
				}
				startedAt = performance.now();
				const finishAt = startedAt + durationMs;
				const warmAt = startedAt + warmupMs;
				if (warmupMs === 0) {
					warmRssBytes = ready.rssBytes;
					warmAtMs = 0;
				}
				let nextReportAt =
					warmupMs === 0 ? startedAt + reportEveryMs : Math.min(startedAt + reportEveryMs, warmAt);
				phase = warmupMs === 0 ? "measure" : "warmup";
				emitFn(reportDataFn("ready", undefined, ready.rssBytes));
				while (performance.now() < finishAt) {
					const { tickMs } = await worker.requestFn("tick");
					assert.ok(tickMs !== undefined);
					ticks++;
					latencies[windowTicks % latencyWindow] = tickMs;
					windowTicks++;
					maxTickMs = Math.max(maxTickMs ?? 0, tickMs);
					const now = performance.now();
					if (now >= nextReportAt && now < finishAt) {
						const sampledRssBytes = await sampleFn(true);
						emitFn(reportDataFn("progress", undefined, sampledRssBytes));
						latencies.length = 0;
						windowTicks = 0;
						maxTickMs = undefined;
						nextReportAt = Math.min(
							now + reportEveryMs,
							warmRssBytes === undefined ? warmAt : finishAt,
						);
					}
				}
				endedAt = performance.now();
				const sampledRssBytes = await sampleFn(false);
				assert.ok(lastPulseTick > 0, "The world must complete at least one Interval pulse.");
				measured = emitFn(reportDataFn("measured", undefined, sampledRssBytes));
				phase = "verify";
				assert.deepEqual((await worker.requestFn("verify")).world, world);
				reason = "completed";
			} catch (error) {
				const stop = worker.reasonFn();
				reason = stop?.reason ?? "error";
				detail = stop?.detail ?? String(error);
			} finally {
				endedAt ??= performance.now();
				if (recording) {
					const previousPhase = phase;
					phase = "profile-save";
					try {
						await recording.stopFn();
						profileFile = recording.file;
					} catch (error) {
						profileError = String(error);
						if (reason === "completed") reason = "profile-error";
					} finally {
						phase = previousPhase;
					}
				}
				const closed = await worker.closeFn().finally(() => clearInterval(heartbeat));
				if (reason === "completed" || reason === "profile-error") {
					const stop = worker.reasonFn();
					if (stop) {
						reason = stop.reason;
						detail = stop.detail;
					} else if (!closed) {
						reason = "worker-error";
						detail = "The worker failed to release the Session cleanly.";
					}
				}
			}
			const result = emitFn(
				measured && (reason === "completed" || reason === "profile-error")
					? {
							...measured,
							kind: reason,
							phase,
							detail: detail ?? profileError,
						}
					: reportDataFn(reason, detail ?? profileError),
			);
			writeFileSync(
				join(output, "summary.json"),
				JSON.stringify(
					{
						...result,
						profileFile,
						profileError,
					},
					null,
					2,
				) + "\n",
			);
			return reason;
		});
	});
