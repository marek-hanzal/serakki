import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { Clock, Effect, Random, Scheduler } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { selectSimulationSpacesFn } from "~/game-tick/fn/selectSimulationSpacesFn";
import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { createGameWorkerSchedulerFx } from "~/game-worker/fx/createGameWorkerSchedulerFx";
import { summarizeEngineBenchmarkFn } from "~/serakki-utils/fn/summarizeEngineBenchmarkFn";
import { EngineBenchmarkInputSchema } from "~/serakki-utils/schema/EngineBenchmarkInputSchema";
import { EngineBenchmarkResultSchema } from "~/serakki-utils/schema/EngineBenchmarkResultSchema";

const hashFn = (value: string) => createHash("sha256").update(value).digest("hex");
const emptyWorkFn = () => ({
	moves: 0,
	interactions: 0,
	jobs: 0,
	deliveries: 0,
	expiries: 0,
	hits: 0,
	spaceHits: 0,
	evaluations: 0,
	attempts: 0,
});
const runFx = Effect.gen(function* () {
	const input = EngineBenchmarkInputSchema.parse(
		JSON.parse(yield* Effect.promise(() => readFile(process.argv[2], "utf8"))),
	);
	const config = GameConfigSchema.parse(input.config);
	const diagnostics = yield* validateGameConfigFx({
		config,
		provenance: {
			items: {},
		},
	});
	assert.equal(
		diagnostics.filter(({ severity }) => severity === "error").length,
		0,
		JSON.stringify(diagnostics.slice(0, 8)),
	);
	const scheduler = yield* createGameWorkerSchedulerFx();
	let identity = 0;
	return yield* Effect.gen(function* () {
		yield* startFx();
		// Fixture intents are admitted with the complete canonical Runtime, once, before measurement.
		yield* modifyRuntimeFx((runtime) =>
			Effect.succeed([
				undefined,
				{
					...runtime,
					jobQueue: runtime.items.flatMap((item) => {
						const uid = item.item.production?.defaultLineUid;
						if (uid === undefined) return [];
						return [
							{
								id: `benchmark:queue:${item.id}`,
								ownerItemId: item.id,
								executionUid: readItemLineUseUidFn({
									type: "production",
									uid,
								}),
							},
						];
					}),
				},
			] as const),
		);
		const initial = yield* readRuntimeFx();
		const startupMs = performance.now();
		const stepsPerRotation = Math.max(
			1,
			Math.ceil(BackgroundSimulationWindowMs / SimulationStepMs),
		);
		const hubs = new Set(
			input.hubUids.map((spaceUid) =>
				readSpaceInstanceIdFn({
					spaceUid,
				}),
			),
		);
		hubs.delete(initial.currentSpace);
		const hubSlots = Array.from(
			{
				length: stepsPerRotation,
			},
			(_, cursor) =>
				[
					...selectSimulationSpacesFn({
						...initial,
						spaceSimulationCursor: cursor,
					}).spaces,
				].filter((id) => hubs.has(id)).length,
		);
		assert.equal(
			hubSlots.reduce((total, count) => total + count, 0),
			hubs.size,
		);
		if (input.collidingHubs) {
			assert.equal(hubs.size, 8);
			assert.equal(
				hubSlots.filter((count) => count > 0).length,
				1,
				"Collision fixture no longer collides; update its IDs for the new cadence policy",
			);
		}
		// Seven background visits cover the fixture's longest repeating Lifetime.
		const cycleRotations = 7;
		assert.equal(
			config.items["stress:lifetime:0"].lifetime?.durationMs,
			cycleRotations * SimulationStepMs,
		);
		const measuredRotations = 2 * cycleRotations;
		const warmupSteps = cycleRotations * stepsPerRotation;
		for (let index = 0; index < warmupSteps; index++)
			yield* advanceRuntimeElapsedFx({
				elapsedMs: SimulationStepMs,
			});
		const store = yield* CommittedTransitionsFx;
		const blocks: EngineBenchmarkResultSchema.Type["blocks"] = [];
		const work = emptyWorkFn();
		const all: number[] = [];
		for (let block = 0; block < measuredRotations; block++) {
			const samples: number[] = [];
			const batchSizes: number[] = [];
			const hubBatches: number[] = [];
			const activity = emptyWorkFn();
			for (let index = 0; index < stepsPerRotation; index++) {
				const before = yield* readRuntimeFx();
				const selected = selectSimulationSpacesFn(before).spaces;
				batchSizes.push(selected.size);
				hubBatches.push(
					[
						...selected,
					].filter((id) => hubs.has(id)).length,
				);
				const at = yield* Clock.currentTimeNanos;
				const reaction = yield* advanceRuntimeElapsedFx({
					elapsedMs: SimulationStepMs,
				});
				const end = yield* Clock.currentTimeNanos;
				assert.equal(reaction.rejections, 0, "Reaction cascade limit reached");
				samples.push(Number(end - at) / 1_000_000);
				activity.evaluations += reaction.evaluations;
				activity.attempts += reaction.attempts;
				const transition = yield* store.read;
				for (const event of transition.events) {
					activity.moves += Number(event.type === "item:moved");
					activity.interactions += Number(event.type === "item:interacted");
					activity.jobs += Number(event.type === "job:completed");
					activity.deliveries += Number(event.type === "line-input:autofill-started");
					activity.expiries += Number(event.type === "item:expired");
					if (event.type === "counter:changed") {
						if (event.counterUid === "hits")
							activity.hits += Math.max(0, event.state.value - event.previous.value);
						if (event.counterUid === "spaceHits")
							activity.spaceHits += Math.max(
								0,
								event.state.value - event.previous.value,
							);
					}
				}
			}
			all.push(...samples);
			work.moves += activity.moves;
			work.interactions += activity.interactions;
			work.jobs += activity.jobs;
			work.deliveries += activity.deliveries;
			work.expiries += activity.expiries;
			work.hits += activity.hits;
			work.spaceHits += activity.spaceHits;
			work.evaluations += activity.evaluations;
			work.attempts += activity.attempts;
			const runtime = yield* readRuntimeFx();
			assert.equal(runtime.items.length, initial.items.length, "Fixture population changed");
			blocks.push({
				...summarizeEngineBenchmarkFn(samples, SimulationStepMs),
				samples,
				batchSizes,
				hubBatches,
				items: runtime.items.length,
				jobs: runtime.jobs.length,
				queued: runtime.jobQueue.length,
				work: activity,
			});
			yield* Effect.sync(() =>
				console.error(
					`${input.name}: block ${block + 1}/${measuredRotations}, ${blocks.at(-1)?.mean.toFixed(1)} ms`,
				),
			);
		}
		for (const [index, cycle] of [
			blocks.slice(0, cycleRotations),
			blocks.slice(cycleRotations),
		].entries())
			for (const key of [
				"moves",
				"interactions",
				"jobs",
				"deliveries",
				"expiries",
				"hits",
				"spaceHits",
				"attempts",
			] as const)
				assert(
					cycle.some(({ work }) => work[key] > 0),
					`Inactive ${key} in measured renewal cycle ${index + 1}`,
				);
		const runtime = yield* readRuntimeFx();
		const currentDefinition = config.spaces[input.current];
		const geometry: Record<string, number> = {};
		for (const space of config.spaces) {
			const key = `${space.width}×${space.height}`;
			geometry[key] = (geometry[key] ?? 0) + 1;
		}
		return EngineBenchmarkResultSchema.parse({
			name: input.name,
			description: input.description,
			node: process.version,
			policyMs: BackgroundSimulationWindowMs,
			stepMs: SimulationStepMs,
			startupMs,
			warmupSteps,
			measuredSteps: all.length,
			spaces: config.spaces.length,
			items: initial.items.length,
			activeOwners: initial.items.filter(
				({ item }) =>
					item.interval !== undefined ||
					item.lifetime !== undefined ||
					item.production !== undefined ||
					item.reactions?.length,
			).length,
			currentItems: initial.items.filter(
				({ location }) =>
					location.scope === "board" && location.space === initial.currentSpace,
			).length,
			currentGeometry: `${currentDefinition.width}×${currentDefinition.height}`,
			backgroundHubs: hubs.size,
			hubSlots,
			worldHash: hashFn(
				JSON.stringify({
					...config,
					start: {
						...config.start,
						currentSpaceUid: "ignored-for-paired-world-hash",
					},
				}),
			),
			finalStateHash: hashFn(
				JSON.stringify(
					fromRuntimeFn({
						runtime,
					}),
				),
			),
			geometry,
			work,
			blocks,
			...summarizeEngineBenchmarkFn(all, SimulationStepMs),
		});
	}).pipe(
		Effect.provide(
			GameRuntimeLayerFx({
				config: prepareGameConfigFn(config),
			}),
		),
		Effect.provideService(
			RuntimeIdentityFx,
			Effect.sync(() => `benchmark:998:${++identity}`),
		),
		Effect.provideService(Scheduler.Scheduler, scheduler),
		Random.withSeed("engine-benchmark:998"),
	);
});

// A fresh process owns one case, including admission, JIT warmup and scoped scheduler teardown.
const result = await Effect.runPromise(Effect.scoped(runFx));
await writeFile(process.argv[3], JSON.stringify(result));
