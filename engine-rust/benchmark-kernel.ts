import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { Effect, Random, Scheduler } from "effect";
import { z } from "zod";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { startFx } from "~/game-start/fx/startFx";
import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { selectSimulationSpacesFn } from "~/game-tick/fn/selectSimulationSpacesFn";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { createGameWorkerSchedulerFx } from "~/game-worker/fx/createGameWorkerSchedulerFx";
import { RustAppliedSchema } from "~/game-worker-shadow/schema/RustAppliedSchema";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { summarizeEngineBenchmarkFn } from "~/serakki-utils/fn/summarizeEngineBenchmarkFn";
import { EngineBenchmarkInputSchema } from "~/serakki-utils/schema/EngineBenchmarkInputSchema";
import { EngineBenchmarkResultSchema } from "~/serakki-utils/schema/EngineBenchmarkResultSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

const stepsPerRotation = Math.ceil(BackgroundSimulationWindowMs / SimulationStepMs);
const warmupSteps = 7 * stepsPerRotation;
const measuredSteps = 14 * stepsPerRotation;
const seed = "engine-benchmark:998:paired";
const namespace = "benchmark:measure";
const preferences = {
	simpleMode: false,
	cheats: false,
} as const;
const operation = JSON.stringify({
	op: "simulation.advance",
	payload: {
		steps: 1,
	},
});
const outcome = {
	kind: "ok",
	result: {
		op: "simulation.advance",
		value: {
			steps: 1,
			simulatedMs: SimulationStepMs,
		},
	},
} as const;
const measuredSchema = z.strictObject({
	coreMs: z.number().nonnegative(),
	applied: RustAppliedSchema,
});
const preparedSchema = EngineBenchmarkInputSchema.extend({
	checkpoint: z.strictObject({
		sequence: z.number().int().nonnegative(),
		state: StateSchema,
	}),
	revisions: z.record(z.string(), z.string()),
	metadata: EngineBenchmarkResultSchema.pick({
		spaces: true,
		items: true,
		activeOwners: true,
		currentItems: true,
		currentGeometry: true,
		backgroundHubs: true,
		hubSlots: true,
		geometry: true,
		worldHash: true,
	}),
	slots: z.array(
		z.strictObject({
			size: z.number().int(),
			hubs: z.number().int(),
		}),
	),
});
type Prepared = z.infer<typeof preparedSchema>;
const hashFn = (value: string) => createHash("sha256").update(value).digest("hex");
const stateHashFn = (state: StateSchema.Type) => {
	// JSON key order is transport spelling, not an engine value. Use one key dictionary
	// for all object levels; array/identity order remains exact.
	const keys = new Set<string>();
	JSON.stringify(state, (_key, value: unknown) => {
		if (value !== null && typeof value === "object" && !Array.isArray(value))
			for (const key of Object.keys(value)) keys.add(key);
		return value;
	});
	return hashFn(
		JSON.stringify(
			state,
			[
				...keys,
			].sort(),
		),
	);
};
const emptyWorkFn = () => ({
	moves: 0,
	interactions: 0,
	jobs: 0,
	hits: 0,
});
const readWorkFn = (events: RustAppliedSchema.Type["events"]) => {
	const work = emptyWorkFn();
	for (const event of events) {
		work.moves += Number(event.type === "item:moved");
		work.interactions += Number(event.type === "item:interacted");
		work.jobs += Number(event.type === "job:completed");
		if (event.type === "counter:changed" && event.counterUid === "hits")
			work.hits += Math.max(0, event.state.value - event.previous.value);
	}
	return work;
};
const readMeasuredFn = (source: string) => {
	const raw: unknown = JSON.parse(source);
	const parsed = measuredSchema.parse(raw);
	assert.deepEqual(parsed, raw, "Benchmark reader repaired an observed engine value");
	assert.equal(parsed.applied.outcome.kind, "ok", JSON.stringify(parsed.applied.outcome));
	return parsed;
};
const wasmFx = (input: Prepared) =>
	Effect.acquireRelease(
		Effect.sync(() => {
			const require = createRequire(import.meta.url);
			const {
				WasmEngine,
			}: typeof import("../.out/engine-rust/wasm-node/serakki_engine_experiment") = require(
				process.argv[5],
			);
			return new WasmEngine(
				JSON.stringify({
					checkpoint: input.checkpoint,
					config: input.config,
					preferences,
					revisions: input.revisions,
					seed,
					identityNamespace: namespace,
				}),
			);
		}),
		(engine) => Effect.sync(() => engine.free()),
	);

/** The existing benchmark's one batched paid setup becomes a frozen common input. */
const prepareFx = (input: EngineBenchmarkInputSchema.Type) =>
	Effect.gen(function* () {
		const config = prepareGameConfigFn(input.config);
		const diagnostics = yield* validateGameConfigFx({
			config: input.config,
			provenance: {
				items: {},
			},
		});
		assert.equal(
			diagnostics.filter(({ severity }) => severity === "error").length,
			0,
			JSON.stringify(diagnostics),
		);
		const scheduler = yield* createGameWorkerSchedulerFx();
		let identity = 0;
		return yield* Effect.gen(function* () {
			yield* startFx();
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
			const runtime = yield* readRuntimeFx();
			const store = yield* CommittedTransitionsFx;
			const transition = yield* store.read;
			const hubs = new Set(
				input.hubUids.map((spaceUid) =>
					readSpaceInstanceIdFn({
						spaceUid,
					}),
				),
			);
			hubs.delete(runtime.currentSpace);
			const slots = Array.from(
				{
					length: stepsPerRotation,
				},
				(_, cursor) => {
					const selected = selectSimulationSpacesFn({
						...runtime,
						spaceSimulationCursor: cursor,
					}).spaces;
					return {
						size: selected.size,
						hubs: [
							...selected,
						].filter((id) => hubs.has(id)).length,
					};
				},
			);
			assert.equal(
				slots.reduce((sum, slot) => sum + slot.hubs, 0),
				hubs.size,
			);
			if (input.collidingHubs) {
				assert.equal(hubs.size, 8);
				assert.equal(slots.filter(({ hubs }) => hubs > 0).length, 1);
			}
			assert.equal(
				input.config.items["stress:lifetime:0"].interval?.[0].intervalMs,
				7 * SimulationStepMs,
			);
			const geometry: Record<string, number> = {};
			for (const space of config.spaces) {
				const key = `${space.width}×${space.height}`;
				geometry[key] = (geometry[key] ?? 0) + 1;
			}
			const current = config.spaces[input.current];
			assert.ok(current);
			return preparedSchema.parse({
				...input,
				checkpoint: {
					sequence: transition.sequence,
					state: fromRuntimeFn({
						runtime,
					}),
				},
				revisions: Object.fromEntries(
					runtime.items.map(({ id, revision }) => [
						id,
						revision,
					]),
				),
				slots,
				metadata: {
					spaces: config.spaces.length,
					items: runtime.items.length,
					activeOwners: runtime.items.filter(
						({ item }) => item.interval !== undefined || item.production !== undefined,
					).length,
					currentItems: runtime.items.filter(
						({ location }) => location.space === runtime.currentSpace,
					).length,
					currentGeometry: `${current.width}×${current.height}`,
					backgroundHubs: hubs.size,
					hubSlots: slots.map(({ hubs }) => hubs),
					geometry,
					worldHash: hashFn(
						JSON.stringify({
							...input.config,
							start: {
								...input.config.start,
								currentSpaceUid: "ignored-for-paired-world-hash",
							},
						}),
					),
				},
			});
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config,
					cheatsEnabledFx: Effect.succeed(preferences.cheats),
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

/** TS and WASM resume the same receipt once; no measured step is rebased. */
const runCycleFx = (input: Prepared, mode: "ts" | "rust" | "parity") =>
	Effect.gen(function* () {
		const acquiredAt = performance.now();
		const config = prepareGameConfigFn(input.config);
		let hydrated = 0;
		const initialRuntime = yield* fromStateFx({
			state: input.checkpoint.state,
		}).pipe(
			Effect.provideService(GameConfigFx, config),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => {
					const saved = input.checkpoint.state.items[hydrated++];
					assert.ok(saved);
					const revision = input.revisions[saved.id];
					assert.ok(revision);
					assert.ok(revision.startsWith("revision:"));
					return revision.slice("revision:".length);
				}),
			),
		);
		assert.equal(hydrated, input.checkpoint.state.items.length);
		assert.deepEqual(
			Object.fromEntries(
				initialRuntime.items.map(({ id, revision }) => [
					id,
					revision,
				]),
			),
			input.revisions,
			"Both kernels must resume the exact same revision map",
		);
		assert.deepEqual(
			fromRuntimeFn({
				runtime: initialRuntime,
			}),
			input.checkpoint.state,
		);
		const tsRestoreMs = performance.now() - acquiredAt;
		const rustAt = performance.now();
		const rust = mode === "ts" ? undefined : yield* wasmFx(input);
		if (rust !== undefined) {
			const checkpoint: unknown = JSON.parse(rust.checkpoint_json());
			assert.deepEqual(checkpoint, input.checkpoint);
		}
		const startupMs = mode === "rust" ? performance.now() - rustAt : tsRestoreMs;
		const scheduler = yield* createGameWorkerSchedulerFx();
		let identity = 0;
		return yield* Effect.gen(function* () {
			const store = yield* CommittedTransitionsFx;
			const coreSamples: number[] = [];
			const adapterSamples: number[] = [];
			const blocks: EngineBenchmarkResultSchema.Type["blocks"] = [];
			const batchSizes: number[] = [];
			const hubBatches: number[] = [];
			let blockWork = emptyWorkFn();
			const work = emptyWorkFn();
			let state = input.checkpoint.state;
			let bytes = 0;
			for (let step = 0; step < warmupSteps + measuredSteps; step++) {
				const slot = input.slots[state.spaceSimulationCursor ?? 0];
				assert.ok(slot);
				let measured: z.infer<typeof measuredSchema>;
				let adapterMs: number;
				let outputBytes: number;
				if (mode === "rust") {
					assert.ok(rust);
					const at = performance.now();
					const source = rust.apply_measured_json(operation);
					const raw: unknown = JSON.parse(source);
					adapterMs = performance.now() - at;
					outputBytes = Buffer.byteLength(source);
					measured = measuredSchema.parse(raw);
				} else {
					const at = performance.now();
					yield* advanceRuntimeElapsedFx({
						elapsedMs: SimulationStepMs,
					});
					const coreMs = performance.now() - at;
					const transition = yield* store.read;
					const source = JSON.stringify({
						coreMs,
						applied: {
							sequence: input.checkpoint.sequence + transition.sequence,
							state: fromRuntimeFn({
								runtime: transition.runtime,
							}),
							events: transition.events,
							outcome,
						},
					});
					const raw: unknown = JSON.parse(source);
					adapterMs = performance.now() - at;
					outputBytes = Buffer.byteLength(source);
					measured = measuredSchema.parse(raw);
					if (mode === "parity") {
						assert.deepEqual(measured, raw, "Benchmark reader repaired the TS output");
						assert.ok(rust);
						const observed = readMeasuredFn(rust.apply_measured_json(operation));
						assert.deepEqual(
							observed.applied,
							measured.applied,
							`${input.name}: full step ${step + 1}`,
						);
					}
				}
				assert.equal(
					measured.applied.outcome.kind,
					"ok",
					JSON.stringify(measured.applied.outcome),
				);
				state = measured.applied.state;
				if (step < warmupSteps) {
					if ((step + 1) % stepsPerRotation === 0)
						console.error(`${input.name}/${mode}: warmup ${step + 1}/${warmupSteps}`);
					continue;
				}
				coreSamples.push(measured.coreMs);
				adapterSamples.push(adapterMs);
				batchSizes.push(slot.size);
				hubBatches.push(slot.hubs);
				bytes += outputBytes;
				const activity = readWorkFn(measured.applied.events);
				for (const key of [
					"moves",
					"interactions",
					"jobs",
					"hits",
				] as const) {
					work[key] += activity[key];
					blockWork[key] += activity[key];
				}
				if (coreSamples.length % stepsPerRotation !== 0) continue;
				assert.equal(
					state.items.length,
					input.metadata.items,
					"Fixture population changed",
				);
				const samples = coreSamples.slice(-stepsPerRotation);
				blocks.push({
					...summarizeEngineBenchmarkFn(samples, SimulationStepMs),
					samples,
					batchSizes: batchSizes.slice(-stepsPerRotation),
					hubBatches: hubBatches.slice(-stepsPerRotation),
					items: state.items.length,
					jobs: state.jobs.length,
					work: blockWork,
				});
				blockWork = emptyWorkFn();
				console.error(
					`${input.name}/${mode}: rotation ${blocks.length}/14; core ${blocks.at(-1)?.mean.toFixed(2)} ms`,
				);
			}
			for (const cycle of [
				blocks.slice(0, 7),
				blocks.slice(7),
			])
				for (const key of [
					"moves",
					"interactions",
					"jobs",
					"hits",
				] as const)
					assert(
						cycle.some(({ work }) => work[key] > 0),
						`Inactive ${key} renewal cycle`,
					);
			return {
				backend: mode,
				core: EngineBenchmarkResultSchema.parse({
					...input.metadata,
					name: input.name,
					description: input.description,
					node: process.version,
					policyMs: BackgroundSimulationWindowMs,
					stepMs: SimulationStepMs,
					startupMs,
					warmupSteps,
					measuredSteps,
					finalStateHash: stateHashFn(state),
					work,
					blocks,
					...summarizeEngineBenchmarkFn(coreSamples, SimulationStepMs),
				}),
				adapter: {
					...summarizeEngineBenchmarkFn(adapterSamples, SimulationStepMs),
					samples: adapterSamples,
					bytes,
				},
			};
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config,
					initialRuntime,
					cheatsEnabledFx: Effect.succeed(preferences.cheats),
				}),
			),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `${namespace}:${++identity}`),
			),
			Effect.provideService(Scheduler.Scheduler, scheduler),
			Random.withSeed(seed),
		);
	});

const mode = z
	.enum([
		"prepare",
		"ts",
		"rust",
		"parity",
	])
	.parse(process.argv[2]);
const raw: unknown = JSON.parse(await readFile(process.argv[3], "utf8"));
const result = await Effect.runPromise(
	Effect.scoped(
		Effect.gen(function* () {
			if (mode === "prepare") return yield* prepareFx(EngineBenchmarkInputSchema.parse(raw));
			return yield* runCycleFx(preparedSchema.parse(raw), mode);
		}),
	),
);
await writeFile(process.argv[4], `${JSON.stringify(result)}\n`);
