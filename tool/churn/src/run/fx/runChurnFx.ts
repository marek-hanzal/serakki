// long-file: 297 lines; one supervisor owns the phase loop, its measured replies and the final run state.
import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { Effect } from "effect";
import { recordCpuFx } from "../../../../engine-run/src/profile/fx/recordCpuFx";
import { superviseFx } from "../../../../engine-run/src/worker/fx/superviseFx";
import { DeadlineProbe } from "../../coverage/constant/DeadlineProbe";
import { TransportProbe } from "../../coverage/constant/TransportProbe";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import { ReplySchema } from "../../worker/schema/ReplySchema";
import type { RequestSchema } from "../../worker/schema/RequestSchema";
import { stopFn } from "../fn/stopFn";

/** Repeats one verified lifecycle and keeps the parent responsive during synchronous work. */
export const runChurnFx = ({
	scenario,
	scenarioFile,
	addon,
	output,
	branchProfile,
}: {
	scenario: ScenarioSchema.Type;
	scenarioFile: string;
	addon: string;
	output: string;
	branchProfile?: string;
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
			environment:
				branchProfile === undefined
					? undefined
					: {
							LLVM_PROFILE_FILE: branchProfile,
						},
		});
		return yield* Effect.promise(async () => {
			const startedAt = performance.now();
			const progress = join(output, "progress.jsonl");
			let phase = "construct";
			let last: ReplySchema.Type | undefined;
			let sampledPeaks = {
				spaces: 0,
				items: 0,
				jobs: 0,
			};
			let ticks = 0;
			let deadlineLeadInTicks = 0;
			let advance:
				| {
						steps: number;
						elapsedMs: number;
				  }
				| undefined;
			let longestTickMs = 0;
			let settledAt: number | undefined;
			const samples: number[] = [];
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
				const ordered = samples.toSorted((a, b) => a - b);
				const p95TickMs = ordered[Math.ceil(ordered.length * 0.95) - 1];
				const { counts, world, heapUsedBytes, rollback, refineJobsBeforeMoves, materialRaceFirst } =
					last ?? {};
				const entry = {
					kind,
					detail,
					phase,
					pending,
					pendingMs,
					elapsedMs,
					workerPid: worker.pid,
					ticks: ticks + deadlineLeadInTicks + (advance?.steps ?? 0),
					deadlineLeadInTicks,
					advance,
					counts,
					world,
					sampledPeaks,
					rollback,
					refineJobsBeforeMoves,
					materialRaceFirst,
					p95TickMs,
					longestTickMs,
					latencySamples: ordered.length,
					rssBytes,
					peakRssBytes,
					heapUsedBytes,
					cpuMs,
					cpuPercent,
				};
				appendFileSync(progress, JSON.stringify(entry) + "\n");
				const workload = counts
					? ` · ${counts.cycles} cycles · ${counts.jobsCompleted} completed Jobs · ${counts.jobOutputs} outputs · ${counts.moves}/${counts.merges} Moves/merges · ${counts.rollbacks} rollbacks (${counts.boardRollbacks} Boards)`
					: "";
				const latency = p95TickMs === undefined ? "" : ` · p95 ${p95TickMs.toFixed(2)} ms`;
				const population = world
					? ` · seen ${world.spaces} Spaces / ${world.items} Items / ${world.jobs} Jobs`
					: "";
				const cpu = cpuPercent === undefined ? "" : ` · CPU ${cpuPercent.toFixed(0)}%`;
				const waiting =
					pendingMs !== undefined && pendingMs >= scenario.reportEveryMs
						? ` · waiting ${(pendingMs / 1000).toFixed(1)}s`
						: "";
				const schedule =
					kind === "cycle" && refineJobsBeforeMoves !== undefined && materialRaceFirst !== undefined
						? ` · ${refineJobsBeforeMoves} Refine starts before Moves · material race ${materialRaceFirst}`
						: "";
				console.log(
					`[${(elapsedMs / 1000).toFixed(1)}s] ${kind} ${phase}${waiting}${workload}${latency}${schedule}` +
						` | RSS ${(rssBytes / 2 ** 20).toFixed(1)} MiB${cpu}${population}` +
						(detail ? ` | ${detail}` : ""),
				);
				return entry;
			};
			const phaseFn = async (
				request: RequestSchema.Type,
				label: string = request,
				sampleLatency = true,
			) => {
				phase = label;
				const reply = await worker.requestFn(request);
				last = reply;
				const { spaces, items, jobs } = reply.world;
				sampledPeaks = {
					spaces: Math.max(sampledPeaks.spaces, spaces),
					items: Math.max(sampledPeaks.items, items),
					jobs: Math.max(sampledPeaks.jobs, jobs),
				};
				if (request === "tick") {
					assert.ok(reply.tickMs !== undefined);
					if (sampleLatency) {
						samples[ticks % 1024] = reply.tickMs;
						ticks++;
					} else {
						deadlineLeadInTicks++;
					}
					longestTickMs = Math.max(longestTickMs, reply.tickMs);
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
				await phaseFn("start");
				if (scenario.profile) {
					phase = "profile-start";
					recording = await Effect.runPromise(recordCpuFx(output));
				}
				await phaseFn("tick", "archive startup Tick");
				await phaseFn("start-return", "check archive and start return Job");
				await phaseFn("tick", "return from archive Tick");
				await phaseFn("settle-start", "check return to previous Space");
				await phaseFn("route", "place routing probes");
				await phaseFn("tick", "routing Tick");
				await phaseFn("settle-route", "check routing and clear Boards");
				await phaseFn("deadline", "schedule distant Job and Interval");
				for (let step = 0; step < DeadlineProbe.beforeTicks; step++) {
					await phaseFn("tick", "advance toward distant deadlines", false);
				}
				await phaseFn("before-deadline", "check one millisecond before both deadlines");
				await phaseFn("tick", "distant deadlines mature");
				await phaseFn("check-deadline", "verify Job and Interval order");
				await phaseFn("tick", "second Interval matures");
				await phaseFn("settle-deadline", "verify second Interval and clear its owner");
				await phaseFn("transport", "prepare courier and receiving depot");
				await phaseFn("advance", "advance both transport Ticks");
				assert.ok(last?.advanceMs !== undefined);
				advance = {
					steps: TransportProbe.steps,
					elapsedMs: last.advanceMs,
				};
				await phaseFn("settle-transport", "verify Inventory delivery and return");
				reportFn(
					"advance",
					`${advance.steps} Ticks in one command · ${advance.elapsedMs.toFixed(2)} ms`,
				);
				while ((last?.counts.cycles ?? 0) < (scenario.cycles ?? Infinity)) {
					await phaseFn("seed");
					for (let depth = 1; depth <= scenario.world.inventoryDepth; depth++) {
						await phaseFn("open", `open depth ${depth}`);
						await phaseFn("tick", `open Tick depth ${depth}`);
						await phaseFn("observe", `check depth ${depth}`);
					}
					await phaseFn("tick", "Move Tick");
					await phaseFn("observe", "check Move");
					await phaseFn("tick", "merge Tick");
					await phaseFn("observe", "check merge");
					await phaseFn("forge");
					await phaseFn("tick", "forge Tick");
					await phaseFn("refine");
					await phaseFn("tick", "refine Tick");
					await phaseFn("recycle");
					await phaseFn("arm");
					await phaseFn("tick", "blocked completion Tick");
					await phaseFn("unblock", "check rollback and free sink");
					if (scenario.restoreAtCycle === (last?.counts.cycles ?? 0) + 1)
						await phaseFn("restore", "validate checkpoint and restore before retry");
					await phaseFn("tick", "retry with another ready Job");
					await phaseFn("retry", "check retry and discarded output");
					await phaseFn("retire");
					const rollback = last?.rollback;
					reportFn(
						"cycle",
						rollback &&
							`Job ${rollback.retryJobId} retried at zero · Job ${rollback.laterReadyJobId} discarded`,
					);
				}
				reason = "completed";
			} catch (error) {
				const stop = worker.reasonFn();
				({ reason, detail } = stopFn(
					stop?.reason ?? "error",
					stop?.detail ?? String(error),
					last?.counts.cycles ?? 0,
					scenario,
				));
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
						detail = "The worker failed to release its Session cleanly.";
					}
				}
			}
			return {
				...reportFn(reason, detail ?? profileError),
				profileFile,
				profileError,
			};
		});
	});
