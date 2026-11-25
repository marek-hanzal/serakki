import assert from "node:assert/strict";
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Effect } from "effect";
import { recordCpuFx } from "../../../../engine-run/src/profile/fx/recordCpuFx";
import { superviseFx } from "../../../../engine-run/src/worker/fx/superviseFx";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import { ReplySchema } from "../../worker/schema/ReplySchema";
import type { Request } from "../../worker/type/Request";

/** Grows the Session until a watchdog stops it and reports each verified load. */
export const runSaturationFx = ({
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
		const { world: layout, ramp, limits } = scenario;
		const worker = yield* superviseFx<Request, ReplySchema.Type>({
			worker: new URL("../../worker.ts", import.meta.url),
			args: [
				scenarioFile,
				addon,
			],
			limits,
			readReplyFn: (message) => ReplySchema.parse(message),
		});
		const started = performance.now();
		const progressFile = join(output, "progress.jsonl");
		let phase = "construct";
		let ticks = 0;
		let stageTicks = 0;
		let completedStages = 0;
		let targetSpaces = layout.globalSpaces;
		let world: ReplySchema.Type["world"];
		let pulsedItems: number | undefined;
		let jsHeapBytes: number | undefined;
		let samples: number[] = [];
		let lastTickMs: number | undefined;
		let maxTickMs: number | undefined;
		let openingMs: number | undefined;
		let openingTickMs: number | undefined;
		let lastCpuMs = 0;
		let lastCpuSampleAtMs: number | undefined;
		const windowSize = 1024;
		const reportFn = (kind: string, detail?: string) => {
			const { pending, pendingMs, rssBytes, peakRssBytes, cpuMs, cpuSampleAtMs } = worker.statsFn();
			// Stage transitions can happen faster than a reader can follow the console.
			const stageEvent = kind === "opening" || kind === "stage-start" || kind === "stage-completed";
			const now = performance.now();
			let cpuPercent: number | undefined;
			if (!stageEvent && cpuSampleAtMs !== undefined) {
				if (lastCpuSampleAtMs === undefined) {
					lastCpuSampleAtMs = cpuSampleAtMs;
					lastCpuMs = cpuMs;
				} else if (cpuSampleAtMs - lastCpuSampleAtMs >= scenario.reportEveryMs) {
					cpuPercent = ((cpuMs - lastCpuMs) / (cpuSampleAtMs - lastCpuSampleAtMs)) * 100;
					lastCpuSampleAtMs = cpuSampleAtMs;
					lastCpuMs = cpuMs;
				}
			}
			const ordered = samples.toSorted((a, b) => a - b);
			const p95TickMs = ordered[Math.ceil(ordered.length * 0.95) - 1];
			const record = {
				kind,
				detail,
				phase,
				pending,
				pendingMs,
				workerPid: worker.pid,
				elapsedMs: now - started,
				ticks,
				stageTicks,
				completedStages,
				targetSpaces,
				world,
				pulsedItems,
				lastTickMs,
				p95TickMs,
				maxTickMs,
				latencySamples: ordered.length,
				openingMs,
				openingTickMs,
				rssBytes,
				peakRssBytes,
				jsHeapBytes,
				cpuMs,
				cpuPercent,
			};
			appendFileSync(progressFile, JSON.stringify(record) + "\n");
			if (stageEvent) return record;
			const counts = world
				? ` | ${world.spaces} Spaces (${world.inventories} inventories, depth ${world.inventoryDepth}) · ${world.items} Items`
				: "";
			const latency =
				p95TickMs === undefined
					? ""
					: ` | Tick ${lastTickMs?.toFixed(2)} ms · p95 ${p95TickMs.toFixed(2)} ms`;
			const cpu = cpuPercent === undefined ? "" : ` · CPU ${cpuPercent.toFixed(0)}%`;
			const target = targetSpaces === world?.spaces ? "" : ` → ${targetSpaces} Spaces`;
			const waiting =
				pending && pendingMs !== undefined && pendingMs >= scenario.reportEveryMs
					? ` · ${pending} pending ${(pendingMs / 1000).toFixed(1)}s`
					: "";
			console.log(
				`[${(record.elapsedMs / 1000).toFixed(1)}s] ${kind} ${phase}${target} | Tick #${ticks}${counts}${latency}` +
					` | RSS ${(rssBytes / 2 ** 20).toFixed(1)} MiB · peak ${(peakRssBytes / 2 ** 20).toFixed(1)} MiB${cpu}` +
					waiting +
					(detail ? ` | ${detail}` : ""),
			);
			return record;
		};
		const tickFn = async () => {
			const { tickMs } = await worker.requestFn("tick");
			assert.ok(tickMs !== undefined);
			ticks++;
			return tickMs;
		};
		const observeFn = async () => {
			const reply = await worker.requestFn("observe");
			assert.ok(reply.world, "Worker did not return a World snapshot.");
			world = reply.world;
			jsHeapBytes = reply.jsHeapBytes;
			assert.equal(world.spaces, targetSpaces);
			assert.equal(world.items, targetSpaces * (layout.itemsPerSpace + 1));
		};
		return yield* Effect.promise(async () => {
			let reason: string;
			let detail: string | undefined;
			let profileFile: string | undefined;
			let profileError: string | undefined;
			let status: ReturnType<typeof setInterval> | undefined;
			try {
				reportFn("start");
				status = setInterval(() => {
					try {
						reportFn("progress");
					} catch (error) {
						worker.reportFailedFn(error);
					}
				}, scenario.reportEveryMs);
				await worker.requestFn("start");
				for (;;) {
					pulsedItems = undefined;
					phase = "observe";
					await observeFn();
					phase = "measure";
					samples = [];
					stageTicks = 0;
					lastTickMs = undefined;
					maxTickMs = undefined;
					reportFn("stage-start");
					const profile = scenario.profile?.spaces === targetSpaces ? scenario.profile : undefined;
					if (profile !== undefined) {
						phase = "profile-start";
						reportFn("profile-starting");
					}
					let recording =
						profile === undefined ? undefined : await Effect.runPromise(recordCpuFx(output));
					phase = "measure";
					const saveProfileFn = async () => {
						const active = recording;
						if (active === undefined) return;
						recording = undefined;
						try {
							await active.stopFn();
							profileFile = active.file;
						} catch (error) {
							profileError = String(error);
							throw error;
						}
					};
					try {
						while (stageTicks < ramp.ticksPerStage) {
							const elapsed = await tickFn();
							samples[stageTicks % windowSize] = elapsed;
							lastTickMs = elapsed;
							maxTickMs = Math.max(maxTickMs ?? 0, elapsed);
							stageTicks++;
							if (recording !== undefined && stageTicks === profile?.ticks) {
								phase = "profile-save";
								reportFn("profile-saving");
								await saveProfileFn();
								reportFn("profile-saved", profileFile);
								phase = "measure";
							}
						}
					} finally {
						if (recording !== undefined) await saveProfileFn();
					}
					phase = "verify";
					const verified = await worker.requestFn("verify");
					pulsedItems = verified.pulsedItems;
					jsHeapBytes = verified.jsHeapBytes;
					assert.equal(
						pulsedItems,
						layout.globalSpaces * layout.itemsPerSpace,
						"Each new worker Item must pulse in its stage.",
					);
					completedStages++;
					reportFn("stage-completed");

					phase = "open";
					targetSpaces += layout.globalSpaces;
					openingMs = undefined;
					openingTickMs = undefined;
					const before = performance.now();
					reportFn("opening");
					await worker.requestFn("open");
					openingTickMs = await tickFn();
					openingMs = performance.now() - before;
				}
			} catch (error) {
				if (phase === "profile-start") profileError = String(error);
				const stop = worker.reasonFn();
				reason = stop?.reason ?? "error";
				detail = stop?.detail ?? String(error);
			} finally {
				clearInterval(status);
				await worker.closeFn();
			}
			const result = reportFn(reason, detail);
			if (profileError !== undefined && profileError !== detail)
				console.error(`CPU profile failed. ${profileError}`);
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
			console.log(`Report ${output}`);
			return {
				reason,
				profileError,
			};
		});
	});
