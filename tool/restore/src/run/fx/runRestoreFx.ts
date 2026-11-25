import assert from "node:assert/strict";
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Effect } from "effect";
import { recordCpuFx } from "../../../../engine-run/src/profile/fx/recordCpuFx";
import { superviseFx } from "../../../../engine-run/src/worker/fx/superviseFx";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import { ReplySchema } from "../../worker/schema/ReplySchema";
import type { RequestSchema } from "../../worker/schema/RequestSchema";
import { Timing } from "../../world/constant/Timing";

const percentileFn = (samples: readonly number[]) =>
	samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * 0.95) - 1];
const reportWindow = 1024;

/** The parent keeps reporting and enforces limits while the paired Sessions are in native calls. */
export const runRestoreFx = ({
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
		const worker = yield* superviseFx<RequestSchema.Type, ReplySchema.Type>({
			worker: new URL("../../worker.ts", import.meta.url),
			args: [
				scenarioFile,
				addon,
			],
			limits: {
				...scenario.limits,
				maxWallMs: scenario.durationMs,
			},
			readReplyFn: (message) => ReplySchema.parse(message),
		});
		return yield* Effect.promise(async () => {
			const startedAt = performance.now();
			const progress = join(output, "progress.jsonl");
			const tickSamples: number[] = [];
			const saveSamples: number[] = [];
			const restoreSamples: number[] = [];
			let ticks = 0;
			let cycleTick = 0;
			let phase = "construct";
			let last: ReplySchema.Type | undefined;
			let lastCheckpointBytes: number | undefined;
			let peakCheckpointBytes = 0;
			let settledAt: number | undefined;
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
			const reportFn = (kind: string, detail?: string) => {
				const { pending, pendingMs, rssBytes, peakRssBytes, cpuMs, cpuSampleAtMs } =
					worker.statsFn();
				const elapsedMs = (settledAt ?? performance.now()) - startedAt;
				let cpuPercent: number | undefined;
				if (cpuSampleAtMs !== undefined && cpuSampleAtMs !== cpuBaseline?.atMs) {
					if (cpuBaseline)
						cpuPercent = (100 * (cpuMs - cpuBaseline.cpuMs)) / (cpuSampleAtMs - cpuBaseline.atMs);
					cpuBaseline = {
						atMs: cpuSampleAtMs,
						cpuMs,
					};
				}
				const p95TickMs = percentileFn(tickSamples);
				const p95SaveMs = percentileFn(saveSamples);
				const p95RestoreMs = percentileFn(restoreSamples);
				const entry = {
					kind,
					detail,
					phase,
					cycleTick,
					pending,
					pendingMs,
					elapsedMs,
					workerPid: worker.pid,
					ticks,
					cycles: last?.cycles,
					restores: last?.restores,
					retries: last?.retries,
					workJobs: last?.workJobs,
					commands: last?.commands,
					witness: last?.witness,
					lastCheckpointBytes,
					peakCheckpointBytes,
					p95TickMs,
					p95SaveMs,
					p95RestoreMs,
					tickSamples: tickSamples.length,
					restoreSamples: restoreSamples.length,
					rssBytes,
					peakRssBytes,
					heapUsedBytes: last?.heapUsedBytes,
					cpuMs,
					cpuPercent,
				};
				appendFileSync(progress, JSON.stringify(entry) + "\n");
				const waiting =
					pendingMs !== undefined && pendingMs >= scenario.reportEveryMs
						? ` · waiting ${(pendingMs / 1000).toFixed(1)}s`
						: "";
				const latency =
					p95SaveMs !== undefined && p95RestoreMs !== undefined && lastCheckpointBytes !== undefined
						? ` · p95 save ${p95SaveMs.toFixed(2)} ms / restore ${p95RestoreMs.toFixed(2)} ms · ${(lastCheckpointBytes / 1024).toFixed(1)} KiB`
						: "";
				const cpu = cpuPercent === undefined ? "" : ` · CPU ${cpuPercent.toFixed(0)}%`;
				console.log(
					`[${(elapsedMs / 1000).toFixed(1)}s] ${kind} ${phase} ${cycleTick}${waiting}` +
						` · ${last?.cycles ?? 0} cycles · ${ticks} Ticks · ${last?.restores ?? 0} restores · ${last?.retries ?? 0} retries${latency}` +
						` | RSS ${(rssBytes / 2 ** 20).toFixed(1)} MiB${cpu}` +
						(detail ? ` | ${detail}` : ""),
				);
				return entry;
			};
			const requestFn = async (request: RequestSchema.Type) => {
				phase = request;
				last = await worker.requestFn(request);
				if (request === "tick") {
					assert.ok(last.tickMs !== undefined);
					tickSamples[ticks % reportWindow] = last.tickMs;
					ticks++;
				}
				if (last.measurement) {
					const index = (last.restores - 1) % reportWindow;
					saveSamples[index] = last.measurement.saveMs;
					restoreSamples[index] = last.measurement.restoreMs;
					lastCheckpointBytes = last.measurement.checkpointBytes;
					peakCheckpointBytes = Math.max(peakCheckpointBytes, lastCheckpointBytes);
				}
			};
			const heartbeat = setInterval(() => {
				try {
					reportFn("progress");
				} catch (error) {
					worker.reportFailedFn(error);
				}
			}, scenario.reportEveryMs);
			try {
				console.log(`Report ${output}`);
				reportFn("start");
				await requestFn("start");
				if (scenario.profile) {
					phase = "profile-start";
					recording = await Effect.runPromise(recordCpuFx(output));
				}
				while ((last?.cycles ?? 0) < (scenario.cycles ?? Infinity)) {
					cycleTick = 0;
					await requestFn("prepare");
					for (let step = 1; step <= scenario.ticksPerCycle; step++) {
						cycleTick = step;
						await requestFn("tick");
						if (step % scenario.restoreEveryTicks === 0) await requestFn("restore");
						if (step === Timing.blockedTick) await requestFn("unblock");
						if (step === Timing.blockedTick + 1) await requestFn("retry");
						if (step === Timing.jobTicks) await requestFn("finish-jobs");
					}
					await requestFn("finish-cycle");
					reportFn(
						"cycle",
						last?.witness &&
							`Job ${last.witness.jobId} retried at zero · parcel ${last.witness.parcelId}`,
					);
				}
				reason = "completed";
			} catch (error) {
				const stop = worker.reasonFn();
				reason = stop?.reason ?? "error";
				detail = stop?.detail ?? String(error);
				if (reason === "wall-limit" && (scenario.cycles !== undefined || !last?.cycles)) {
					reason = "incomplete";
					detail = "The time budget expired before the requested cycles settled.";
				}
			} finally {
				settledAt = performance.now();
				if (recording) {
					const beforeSave = phase;
					phase = "profile-save";
					try {
						await recording.stopFn();
						profileFile = recording.file;
					} catch (error) {
						profileError = String(error);
						if (reason === "completed" || reason === "wall-limit") {
							reason = "profile-error";
							detail = profileError;
						}
					} finally {
						phase = beforeSave;
					}
				}
				const closed = await worker.closeFn().finally(() => clearInterval(heartbeat));
				if (reason === "completed" || reason === "profile-error") {
					const stop = worker.reasonFn();
					if (stop && (reason === "completed" || stop.reason !== "wall-limit")) {
						reason = stop.reason;
						detail = stop.detail;
					} else if (!stop && !closed) {
						reason = "worker-error";
						detail = "The worker failed to release both Sessions cleanly.";
					}
				}
			}
			const result = reportFn(reason, detail ?? profileError);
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
