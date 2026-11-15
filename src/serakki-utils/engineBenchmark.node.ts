import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { Clock, Effect, Scheduler } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { EngineBenchmarkUids } from "~/serakki-utils/constant/EngineBenchmarkUids";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { createGameWorkerSchedulerFx } from "~/game-worker/fx/createGameWorkerSchedulerFx";
import { summarizeEngineBenchmarkFn } from "~/serakki-utils/fn/summarizeEngineBenchmarkFn";
import { readEngineBenchmarkGameplayFn } from "~/serakki-utils/fn/readEngineBenchmarkGameplayFn";
import { EngineBenchmarkInputSchema } from "~/serakki-utils/schema/EngineBenchmarkInputSchema";
import { EngineBenchmarkResultSchema } from "~/serakki-utils/schema/EngineBenchmarkResultSchema";

const hashFn = (value: string) => createHash("sha256").update(value).digest("hex");
const emptyWorkFn = () => ({
	moves: 0,
	interactions: 0,
	jobs: 0,
	hits: 0,
});
const runFx = Effect.gen(function* () {
	const startedAt = performance.now();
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
	return yield* Effect.gen(function* () {
		yield* startFx();
		// Admit actual paid work once before measurement; no synthetic pending intent exists.
		yield* modifyRuntimeFx((runtime) =>
			Effect.gen(function* () {
				let draft = runtime;
				const facts: EngineFact[] = [];
				for (const item of runtime.items) {
					const productionUid = item.item.production?.lines[0]?.uid;
					if (productionUid === undefined) continue;
					const started = yield* startLineRuntimeFx({
						ownerItemId: item.id,
						productionUid,
						runtime: draft,
					});
					draft = started.runtime;
					facts.push(...started.facts);
				}
				return [
					undefined,
					draft,
					facts,
				] as const;
			}),
		);
		const initial = yield* readRuntimeFx();
		const population =
			input.gameplay === undefined
				? undefined
				: readEngineBenchmarkGameplayFn({
						runtime: initial,
						spaces: config.spaces,
						requested: input.gameplay,
					});
		if (population) assert.deepEqual(population.diagnostics, []);
		const startupMs = performance.now() - startedAt;
		const stepsPerBlock = 50;
		const hubs = new Set(
			initial.spaces
				.filter(
					({ ownerId, creatingDef, id }) =>
						ownerId === 0 &&
						input.hubUids.includes(creatingDef) &&
						id !== initial.currentSpace,
				)
				.map(({ id }) => id),
		);
		const hubSlots = [
			hubs.size,
		];
		// The common 35 s warmup admits fast recurring Jobs; 120 s Jobs remain in flight.
		const warmupBlocks = 7;
		if (input.gameplay === undefined)
			assert.equal(
				config.items[EngineBenchmarkUids.items.lifetime_0].interval?.[0].intervalMs,
				7 * SimulationStepMs,
			);
		const measuredBlocks = 14;
		const warmupSteps = warmupBlocks * stepsPerBlock;
		for (let index = 0; index < warmupSteps; index++)
			yield* advanceRuntimeElapsedFx({
				elapsedMs: SimulationStepMs,
			});
		const store = yield* CommittedTransitionsFx;
		const blocks: EngineBenchmarkResultSchema.Type["blocks"] = [];
		const work = emptyWorkFn();
		const all: number[] = [];
		for (let block = 0; block < measuredBlocks; block++) {
			const samples: number[] = [];
			const batchSizes: number[] = [];
			const hubBatches: number[] = [];
			const activity = emptyWorkFn();
			for (let index = 0; index < stepsPerBlock; index++) {
				const before = yield* readRuntimeFx();
				const selected = before.spaces.map(({ id }) => id);
				batchSizes.push(selected.length);
				hubBatches.push(
					[
						...selected,
					].filter((id) => hubs.has(id)).length,
				);
				const at = yield* Clock.currentTimeNanos;
				yield* advanceRuntimeElapsedFx({
					elapsedMs: SimulationStepMs,
				});
				const end = yield* Clock.currentTimeNanos;
				samples.push(Number(end - at) / 1_000_000);
				const transition = yield* store.read;
				for (const event of transition.events) {
					activity.moves += Number(event.type === "item:moved");
					activity.interactions += Number(event.type === "item:interacted");
					activity.jobs += Number(event.type === "job:completed");
					if (
						event.type === "counter:changed" &&
						event.counterUid === EngineBenchmarkUids.counters.hits
					)
						activity.hits += Math.max(0, event.state.value - event.previous.value);
				}
			}
			all.push(...samples);
			work.moves += activity.moves;
			work.interactions += activity.interactions;
			work.jobs += activity.jobs;
			work.hits += activity.hits;
			const runtime = yield* readRuntimeFx();
			assert.equal(runtime.items.length, initial.items.length, "Fixture population changed");
			blocks.push({
				...summarizeEngineBenchmarkFn(samples, SimulationStepMs),
				samples,
				batchSizes,
				hubBatches,
				items: runtime.items.length,
				jobs: runtime.jobs.length,
				work: activity,
			});
			yield* Effect.sync(() =>
				console.error(
					`${input.name}: block ${block + 1}/${measuredBlocks}, ${blocks.at(-1)?.mean.toFixed(1)} ms`,
				),
			);
		}
		for (const [index, cycle] of [
			blocks.slice(0, warmupBlocks),
			blocks.slice(warmupBlocks),
		].entries())
			for (const key of [
				"moves",
				"interactions",
				"jobs",
				"hits",
			] as const)
				assert(
					cycle.some(({ work }) => work[key] > 0),
					`Inactive ${key} in measured renewal cycle ${index + 1}`,
				);
		const currentDefinition = config.spaces[input.current];
		const geometry: Record<string, number> = {};
		for (const space of config.spaces) {
			const key = `${space.width}×${space.height}`;
			geometry[key] = (geometry[key] ?? 0) + 1;
		}
		const checkpointStore = yield* RuntimeStoreFx;
		const checkpoint = yield* checkpointStore.readCheckpoint;
		const { currentSpaceUid: _viewpoint, ...worldStart } = config.start;
		return EngineBenchmarkResultSchema.parse({
			name: input.name,
			description: input.description,
			node: process.version,
			policyMs: SimulationStepMs,
			stepMs: SimulationStepMs,
			startupMs,
			warmupSteps,
			measuredSteps: all.length,
			spaces: config.spaces.length,
			items: initial.items.length,
			activeOwners: initial.items.filter(
				({ item }) => item.interval !== undefined || item.production !== undefined,
			).length,
			currentItems: initial.items.filter(
				({ location }) => location.space === initial.currentSpace,
			).length,
			currentGeometry: `${currentDefinition.width}×${currentDefinition.height}`,
			backgroundHubs: hubs.size,
			hubSlots,
			worldHash: hashFn(
				JSON.stringify({
					...config,
					start: {
						...worldStart,
					},
				}),
			),
			finalCheckpointHash: hashFn(JSON.stringify(checkpoint)),
			geometry,
			work,
			blocks,
			...summarizeEngineBenchmarkFn(all, SimulationStepMs),
			...(population === undefined
				? {}
				: {
						gameplay: population.gameplay,
					}),
		});
	}).pipe(
		Effect.provide(
			GameRuntimeLayerFx({
				config: prepareGameConfigFn(config),
				random: [
					1,
					2,
					3,
					4,
				],
			}),
		),
		Effect.provideService(Scheduler.Scheduler, scheduler),
	);
});

// A fresh process owns one case, including admission, JIT warmup and scoped scheduler teardown.
const result = await Effect.runPromise(Effect.scoped(runFx));
await writeFile(process.argv[3], JSON.stringify(result));
