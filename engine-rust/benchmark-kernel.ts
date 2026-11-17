import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { Context, Effect, Layer, Scheduler } from "effect";
import { z } from "zod";
import { match } from "ts-pattern";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { startFx } from "~/game-start/fx/startFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { createGameWorkerSchedulerFx } from "~/game-worker/fx/createGameWorkerSchedulerFx";
import { projectNativeGameEventsFn } from "~/game-worker-shadow/fn/projectNativeGameEventsFn";
import { loadNativeGameEngineFx } from "~/game-worker-shadow/fx/loadNativeGameEngineFx";
import type { NativeGameEngine } from "~/game-worker-shadow/type/NativeGameEngine";
import { NativeCommandReplySchema } from "~/game-worker-shadow/schema/NativeCommandReplySchema";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { EngineBenchmarkUids } from "~/serakki-utils/constant/EngineBenchmarkUids";
import { readEngineBenchmarkGameplayFn } from "~/serakki-utils/fn/readEngineBenchmarkGameplayFn";
import { summarizeEngineBenchmarkFn } from "~/serakki-utils/fn/summarizeEngineBenchmarkFn";
import { EngineBenchmarkInputSchema } from "~/serakki-utils/schema/EngineBenchmarkInputSchema";
import { EngineBenchmarkResultSchema } from "~/serakki-utils/schema/EngineBenchmarkResultSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

const stepsPerBlock = 50;
const warmupSteps = 7 * stepsPerBlock;
const measuredSteps = 14 * stepsPerBlock;
const preferences = {
	simpleMode: false,
	cheats: false,
} as const;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf8", {
	fatal: true,
});
const operationValue = {
	op: "simulation.advance",
	payload: {
		steps: 1,
	},
	measure: true,
} as const;
const operation = encoder.encode(JSON.stringify(operationValue));
const outcome = {
	kind: "ok",
	result: null,
} as const;
const preparedSchema = EngineBenchmarkInputSchema.extend({
	checkpoint: CheckpointSchema,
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
		gameplay: true,
	}),
	cohort: z.strictObject({
		size: z.number().int().nonnegative(),
		hubs: z.number().int().nonnegative(),
	}),
});
type Prepared = z.infer<typeof preparedSchema>;
const hashFn = (value: unknown) => {
	// Object key spelling is transport detail; array, identity and event order remain exact.
	const keys = new Set<string>();
	JSON.stringify(value, (_key, entry: unknown) => {
		if (entry !== null && typeof entry === "object" && !Array.isArray(entry))
			for (const key of Object.keys(entry)) keys.add(key);
		return entry;
	});
	return createHash("sha256")
		.update(
			JSON.stringify(
				value,
				[
					...keys,
				].sort(),
			),
		)
		.digest("hex");
};
const decodeFn = (bytes: Uint8Array): unknown => JSON.parse(decoder.decode(bytes));
const readReplyFn = (raw: unknown) => {
	const parsed = NativeCommandReplySchema.parse(raw);
	assert.deepEqual(parsed, raw, "Benchmark reader repaired an observed reply");
	assert.deepEqual(parsed.outcome, outcome);
	assert.notEqual(parsed.coreMs, undefined, "Measured native command omitted coreMs");
	return parsed;
};
const emptyWorkFn = () => ({
	moves: 0,
	interactions: 0,
	jobs: 0,
	hits: 0,
});
const workEventSchema = z
	.object({
		type: z.string(),
	})
	.loose();
const workCounterSchema = z.object({
	counterUid: z.number(),
	state: z.object({
		value: z.number(),
	}),
	previous: z.object({
		value: z.number(),
	}),
});
const readWorkFn = (events: readonly unknown[]) => {
	const work = emptyWorkFn();
	for (const event of events) {
		const parsed = workEventSchema.parse(event);
		work.moves += Number(parsed.type === "item:moved");
		work.interactions += Number(parsed.type === "item:interacted");
		work.jobs += Number(parsed.type === "job:completed");
		if (parsed.type === "counter:changed") {
			const counter = workCounterSchema.parse(event);
			if (counter.counterUid === EngineBenchmarkUids.counters.hits)
				work.hits += Math.max(0, counter.state.value - counter.previous.value);
		}
	}
	return work;
};

/** The existing single batched paid setup publishes one exact continuation checkpoint. */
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
		return yield* Effect.gen(function* () {
			yield* startFx();
			if (!input.ultra)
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
			const store = yield* RuntimeStoreFx;
			const checkpoint = yield* store.readCheckpoint;
			const hubs = new Set(
				runtime.spaces
					.filter(
						({ ownerId, creatingDef, id }) =>
							ownerId === 0 &&
							input.hubUids.includes(creatingDef) &&
							id !== runtime.currentSpace,
					)
					.map(({ id }) => id),
			);
			if (input.gameplay === undefined && !input.ultra)
				assert.equal(
					input.config.items[EngineBenchmarkUids.items.lifetime_0].interval?.[0]
						.intervalMs,
					7 * SimulationStepMs,
				);
			const population =
				input.gameplay === undefined
					? undefined
					: readEngineBenchmarkGameplayFn({
							runtime,
							spaces: config.spaces,
							requested: input.gameplay,
						});
			if (population) assert.deepEqual(population.diagnostics, []);
			const geometry: Record<string, number> = {};
			for (const space of config.spaces) {
				const key = `${space.width}×${space.height}`;
				geometry[key] = (geometry[key] ?? 0) + 1;
			}
			const current = config.spaces[input.current];
			assert.ok(current);
			const { currentSpaceUid: _viewpoint, ...start } = input.config.start;
			return preparedSchema.parse({
				...input,
				checkpoint,
				cohort: {
					size: runtime.spaces.length,
					hubs: hubs.size,
				},
				metadata: {
					spaces: runtime.spaces.length,
					items: runtime.items.length,
					activeOwners: runtime.items.filter(
						({ item }) => item.interval !== undefined || item.production !== undefined,
					).length,
					currentItems: runtime.items.filter(
						({ location }) => location.space === runtime.currentSpace,
					).length,
					currentGeometry: `${current.width}×${current.height}`,
					backgroundHubs: hubs.size,
					hubSlots: [
						hubs.size,
					],
					geometry,
					worldHash: hashFn({
						...input.config,
						start,
					}),
					...(population === undefined
						? {}
						: {
								gameplay: population.gameplay,
							}),
				},
			});
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config,
					random: [
						1,
						2,
						3,
						4,
					],
					cheatsEnabledFx: Effect.succeed(preferences.cheats),
				}),
			),
			Effect.provideService(Scheduler.Scheduler, scheduler),
		);
	});

interface StepSample {
	readonly measured: NativeCommandReplySchema.Type;
	readonly adapterMs: number;
	readonly outputBytes: number;
	readonly checkpoint?: CheckpointSchema.Type;
}

/** The actual native byte call and optional snapshot are timed before schema inspection. */
const measureNativeFx = (
	native: NativeGameEngine,
	boundary: "command" | "snapshot",
	operationBytes: Uint8Array,
	decodeNativeFn: (bytes: Uint8Array) => unknown,
) =>
	Effect.sync((): StepSample => {
		const at = performance.now();
		const reply = native.command(operationBytes),
			raw = decodeNativeFn(reply);
		let outputBytes = reply.byteLength,
			snapshot: unknown;
		if (boundary === "snapshot") {
			const state = native.snapshot();
			snapshot = decodeNativeFn(state);
			outputBytes += state.byteLength;
		}
		const adapterMs = performance.now() - at;
		return {
			measured: readReplyFn(raw),
			adapterMs,
			outputBytes,
			checkpoint: snapshot === undefined ? undefined : CheckpointSchema.parse(snapshot),
		};
	});

/** TS keeps its canonical transaction timer separate from the explicit byte/value projection. */
const measureTsFx = (
	boundary: "command" | "snapshot",
	store: RuntimeStoreFx.Service,
	transitions: CommittedTransitionsFx.Service,
	allocator: RuntimeIdAllocatorFx.Service,
) =>
	Effect.gen(function* () {
		const at = performance.now();
		decodeFn(operation);
		const coreAt = performance.now();
		yield* advanceRuntimeElapsedFx({
			elapsedMs: SimulationStepMs,
		});
		const coreMs = performance.now() - coreAt;
		const transition = yield* transitions.read;
		const reply = encoder.encode(
			JSON.stringify({
				sequence: transition.sequence,
				identityCursor: yield* allocator.readCursor,
				events: projectNativeGameEventsFn(transition.events),
				outcome,
				coreMs,
			}),
		);
		const raw = decodeFn(reply);
		let outputBytes = reply.byteLength,
			snapshot: unknown;
		if (boundary === "snapshot") {
			const state = encoder.encode(JSON.stringify(yield* store.readCheckpoint));
			snapshot = decodeFn(state);
			outputBytes += state.byteLength;
		}
		const adapterMs = performance.now() - at;
		return {
			measured: readReplyFn(raw),
			adapterMs,
			outputBytes,
			checkpoint: snapshot === undefined ? undefined : CheckpointSchema.parse(snapshot),
		} satisfies StepSample;
	});

/** Each fresh backend resumes all four checkpoint owners; no ID/RNG reset occurs after setup. */
const runCycleFx = (
	input: Prepared,
	mode: "ts" | "rust" | "cpp" | "parity" | "verify",
	boundary: "command" | "snapshot",
	verificationSteps: number,
) =>
	Effect.gen(function* () {
		const config = prepareGameConfigFn(input.config);
		const nativeAt = performance.now();
		const binding = mode === "ts" ? undefined : yield* loadNativeGameEngineFx(process.argv[5]);
		if (mode === "cpp") assert.equal(binding?.wireFormat, "serakki-binary-2");
		if (mode === "rust") assert.equal(binding?.wireFormat, undefined);
		const decodeNativeFn = binding === undefined ? decodeFn : binding.decodeFn;
		const operationBytes = binding === undefined ? operation : binding.encodeFn(operationValue);
		const native =
			binding === undefined
				? undefined
				: yield* Effect.acquireRelease(
						Effect.sync(() =>
							binding.createFn(
								binding.encodeFn({
									config: readCoreGameConfigFn(config),
									preferences,
									initial: {
										kind: "restore",
										checkpoint: input.checkpoint,
									},
								}),
							),
						),
						(engine) => Effect.sync(() => engine.free()),
					);
		if (native)
			assert.deepEqual(
				decodeNativeFn(native.snapshot()),
				input.checkpoint,
				"Native restore changed the common checkpoint",
			);
		const nativeStartupMs = performance.now() - nativeAt;
		const acquiredAt = performance.now();
		const scheduler = yield* createGameWorkerSchedulerFx();
		const sampler = yield* Effect.gen(function* () {
			if (mode === "rust" || mode === "cpp") {
				assert.ok(native);
				const engine = native;
				return {
					sampleFx: measureNativeFx(engine, boundary, operationBytes, decodeNativeFn),
					readCheckpointFx: Effect.sync(() =>
						CheckpointSchema.parse(decodeNativeFn(engine.snapshot())),
					),
					startupMs: nativeStartupMs,
				};
			}
			// Build TS services only for the TS reference. The current Scope pins their lifetime through the loop.
			const services = yield* Layer.build(
				GameRuntimeLayerFx({
					config,
					checkpoint: input.checkpoint,
					cheatsEnabledFx: Effect.succeed(preferences.cheats),
				}),
			).pipe(Effect.provideService(Scheduler.Scheduler, scheduler));
			const store = Context.get(services, RuntimeStoreFx),
				transitions = Context.get(services, CommittedTransitionsFx),
				allocator = Context.get(services, RuntimeIdAllocatorFx);
			assert.deepEqual(
				yield* store.readCheckpoint,
				input.checkpoint,
				"TS restore changed the common checkpoint",
			);
			return {
				sampleFx: measureTsFx(boundary, store, transitions, allocator).pipe(
					Effect.provide(services),
					Effect.provideService(Scheduler.Scheduler, scheduler),
				),
				readCheckpointFx: store.readCheckpoint,
				startupMs: performance.now() - acquiredAt,
			};
		});
		return yield* Effect.gen(function* () {
			const startupMs = sampler.startupMs;
			const coreSamples: number[] = [],
				adapterSamples: number[] = [],
				batchSizes: number[] = [],
				hubBatches: number[] = [];
			const blocks: EngineBenchmarkResultSchema.Type["blocks"] = [];
			let blockWork = emptyWorkFn();
			const work = emptyWorkFn();
			let checkpoint = input.checkpoint,
				bytes = 0;
			const verifying = mode === "parity" || mode === "verify";
			const totalSteps = mode === "verify" ? verificationSteps : warmupSteps + measuredSteps;
			for (let step = 0; step < totalSteps; step++) {
				const sample = yield* sampler.sampleFx;
				const { measured, adapterMs, outputBytes } = sample;
				if (sample.checkpoint !== undefined) checkpoint = sample.checkpoint;
				if (verifying) {
					assert.ok(native);
					const observedSample = yield* measureNativeFx(
						native,
						boundary,
						operationBytes,
						decodeNativeFn,
					);
					const observed = observedSample.measured;
					const { coreMs: _nativeTime, ...nativeValue } = observed,
						{ coreMs: _tsTime, ...tsValue } = measured;
					assert.deepEqual(
						nativeValue,
						tsValue,
						`${input.name}: complete ordered reply at step ${step + 1}`,
					);
					checkpoint = yield* sampler.readCheckpointFx;
					assert.deepEqual(
						observedSample.checkpoint ?? decodeNativeFn(native.snapshot()),
						checkpoint,
						`${input.name}: complete checkpoint at step ${step + 1}`,
					);
				}
				const activity = readWorkFn(measured.events);
				if (mode === "verify") {
					for (const key of [
						"moves",
						"interactions",
						"jobs",
						"hits",
					] as const)
						work[key] += activity[key];
					continue;
				}
				if (step < warmupSteps) {
					if ((step + 1) % stepsPerBlock === 0)
						console.error(
							`${input.name}/${mode}/${boundary}: warmup ${step + 1}/${warmupSteps}`,
						);
					continue;
				}
				assert.ok(measured.coreMs !== undefined);
				coreSamples.push(measured.coreMs);
				adapterSamples.push(adapterMs);
				batchSizes.push(input.cohort.size);
				hubBatches.push(input.cohort.hubs);
				bytes += outputBytes;
				for (const key of [
					"moves",
					"interactions",
					"jobs",
					"hits",
				] as const) {
					work[key] += activity[key];
					blockWork[key] += activity[key];
				}
				if (coreSamples.length % stepsPerBlock !== 0) continue;
				// Hot runs capture population only outside the timed interval at block boundaries.
				if (boundary === "command") checkpoint = yield* sampler.readCheckpointFx;
				assert.equal(
					checkpoint.state.items.length,
					input.metadata.items,
					"Fixture population changed",
				);
				const samples = coreSamples.slice(-stepsPerBlock);
				blocks.push({
					...summarizeEngineBenchmarkFn(samples, SimulationStepMs),
					samples,
					batchSizes: batchSizes.slice(-stepsPerBlock),
					hubBatches: hubBatches.slice(-stepsPerBlock),
					items: checkpoint.state.items.length,
					jobs: checkpoint.state.jobs.length,
					work: blockWork,
				});
				blockWork = emptyWorkFn();
				console.error(`${input.name}/${mode}/${boundary}: block ${blocks.length}/14`);
			}
			checkpoint = yield* sampler.readCheckpointFx;
			if (mode === "verify")
				return {
					backend: mode,
					status: "PASS",
					steps: totalSteps,
					checkpoint,
					work,
				};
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
				boundary,
				core: EngineBenchmarkResultSchema.parse({
					...input.metadata,
					name: input.name,
					description: input.description,
					node: process.version,
					policyMs: SimulationStepMs,
					stepMs: SimulationStepMs,
					startupMs,
					warmupSteps,
					measuredSteps,
					finalCheckpointHash: hashFn(checkpoint),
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
		});
	});

const readProfilePopulationFn = (
	checkpoint: CheckpointSchema.Type,
	materialLines: ReadonlySet<number>,
) => {
	assert.equal(checkpoint.state.spaces.length, 64);
	assert.ok(checkpoint.state.spaces.every((space) => space.ownerId === 0));
	const perBoard = new Map(
		checkpoint.state.spaces.map((space) => [
			space.id,
			0,
		]),
	);
	for (const item of checkpoint.state.items) {
		const count = perBoard.get(item.location.space);
		assert.notEqual(count, undefined, "Item escaped the initialized Boards");
		perBoard.set(item.location.space, (count ?? 0) + 1);
	}
	const materialJobs = checkpoint.state.jobs.filter((job) =>
		materialLines.has(job.productionUid),
	).length;
	assert.equal(
		checkpoint.state.items.length + materialJobs,
		64 * 246,
		"Ultra material/lifecycle population drift",
	);
	const counts = [
		...perBoard.values(),
	];
	return {
		items: checkpoint.state.items.length,
		materialJobs,
		minimumPerBoard: Math.min(...counts),
		maximumPerBoard: Math.max(...counts),
	};
};

/** Profiling has its own finite cadence; it never changes the normal 350/700 benchmark. */
const profileNativeFx = (
	input: Prepared,
	steps: number,
	level: "off" | "aggregate",
	witness: boolean,
) =>
	Effect.gen(function* () {
		assert.equal(input.ultra, true, "cpp-profile currently owns only the Ultra preset");
		const config = prepareGameConfigFn(input.config);
		const binding = yield* loadNativeGameEngineFx(process.argv[5]);
		assert.equal(binding.wireFormat, "serakki-binary-2");
		const decodeNativeFn = binding.decodeFn;
		const operationBytes = binding.encodeFn(operationValue);
		const native = yield* Effect.acquireRelease(
			Effect.sync(() =>
				binding.createFn(
					binding.encodeFn({
						config: readCoreGameConfigFn(config),
						preferences,
						initial: {
							kind: "restore",
							checkpoint: input.checkpoint,
						},
						diagnostics: {
							profile: level,
						},
					}),
				),
			),
			(engine) => Effect.sync(() => engine.free()),
		);
		assert.deepEqual(
			decodeNativeFn(native.snapshot()),
			input.checkpoint,
			"Profile restore changed the frozen checkpoint",
		);
		const materialLines = new Set(
			Object.values(input.config.items).flatMap(
				(item) =>
					item.production?.lines
						.filter((line) => line.input.length > 0)
						.map((line) => line.uid) ?? [],
			),
		);

		const initialPopulation = readProfilePopulationFn(input.checkpoint, materialLines);
		const timeline = [];
		const totals: Record<string, number> = {};
		const actors = new Set<number>();
		const eventSchema = z
			.object({
				type: z.string(),
				on: z.string().optional(),
				counterUid: z.number().optional(),
				itemId: z.number().optional(),
				sourceItemId: z.number().optional(),
				targetItemId: z.number().optional(),
				ownerItemId: z.number().optional(),
			})
			.loose();
		const eventsHash = createHash("sha256");
		const profileWarmup = 20;
		let beforeDiagnostics: unknown;
		const memoryBefore = process.memoryUsage();
		for (let index = 0; index < profileWarmup + steps; index++) {
			if (index === profileWarmup) beforeDiagnostics = decodeNativeFn(native.diagnostics());
			const startEpochMs = performance.timeOrigin + performance.now();
			const at = performance.now();
			const bytes = native.command(operationBytes);
			const raw = decodeNativeFn(bytes);
			const wholeMs = performance.now() - at;
			const endEpochMs = performance.timeOrigin + performance.now();
			const reply = readReplyFn(raw);
			assert.ok(reply.coreMs !== undefined);
			eventsHash.update(
				JSON.stringify({
					sequence: reply.sequence,
					identityCursor: reply.identityCursor,
					events: reply.events,
				}),
			);
			const counts: Record<string, number> = {};
			for (const rawEvent of reply.events) {
				const event = eventSchema.parse(rawEvent);
				const key = match(event.type)
					.with("item:interacted", () => `${event.type}:${event.on}`)
					.with("counter:changed", () => `${event.type}:${event.counterUid}`)
					.otherwise(() => event.type);
				counts[key] = (counts[key] ?? 0) + 1;
				if (index >= profileWarmup) {
					totals[key] = (totals[key] ?? 0) + 1;
					for (const id of [
						event.itemId,
						event.sourceItemId,
						event.targetItemId,
						event.ownerItemId,
					])
						if (id !== undefined) actors.add(id);
				}
			}
			const population = witness
				? readProfilePopulationFn(
						CheckpointSchema.parse(decodeNativeFn(native.snapshot())),
						materialLines,
					)
				: undefined;
			timeline.push({
				step: index + 1,
				measuredIndex: index < profileWarmup ? null : index - profileWarmup,
				sequence: reply.sequence,
				startEpochMs,
				endEpochMs,
				coreMs: reply.coreMs,
				wholeMs,
				bytes: bytes.byteLength,
				events: counts,
				...(population
					? {
							population,
						}
					: {}),
			});
			process.stderr.write(
				`Ultra ${level} ${index + 1}/${profileWarmup + steps}: core=${reply.coreMs.toFixed(2)}ms whole=${wholeMs.toFixed(2)}ms events=${reply.events.length}\n`,
			);
		}
		const afterDiagnostics = decodeNativeFn(native.diagnostics());
		const checkpoint = CheckpointSchema.parse(decodeNativeFn(native.snapshot()));
		const finalPopulation = readProfilePopulationFn(checkpoint, materialLines);
		for (const event of [
			"item:moved",
			"item:interacted:apply",
			"item:interacted:receive",
			"item:spawned",
			"item:removed",
			"item:consumed",
			"job:started",
			"job:completed",
			"counter:changed:6",
		])
			assert.ok((totals[event] ?? 0) > 0, `Inactive Ultra path: ${event}`);
		const measured = timeline.filter((sample) => sample.measuredIndex !== null);
		return {
			name: input.name,
			pid: process.pid,
			node: process.version,
			profile: level,
			witness,
			warmupSteps: profileWarmup,
			measuredSteps: steps,
			stepMs: SimulationStepMs,
			core: summarizeEngineBenchmarkFn(
				measured.map((sample) => sample.coreMs),
				SimulationStepMs,
			),
			whole: summarizeEngineBenchmarkFn(
				measured.map((sample) => sample.wholeMs),
				SimulationStepMs,
			),
			timeline,
			events: totals,
			uniqueActors: actors.size,
			eventsHash: eventsHash.digest("hex"),
			initialPopulation,
			finalPopulation,
			finalCheckpointHash: hashFn(checkpoint),
			beforeDiagnostics,
			afterDiagnostics,
			memoryBefore,
			memoryAfter: process.memoryUsage(),
		};
	});

const mode = z
	.enum([
		"prepare",
		"ts",
		"rust",
		"cpp",
		"parity",
		"verify",
		"profile",
	])
	.parse(process.argv[2]);
const boundary = z
	.enum([
		"command",
		"snapshot",
	])
	.parse(process.argv[6] ?? "command");
const verificationSteps = z.coerce
	.number()
	.int()
	.positive()
	.max(warmupSteps + measuredSteps)
	.parse(process.argv[7] ?? 30);
const raw: unknown = JSON.parse(await readFile(process.argv[3], "utf8"));
const result = await Effect.runPromise(
	Effect.scoped(
		Effect.gen(function* () {
			if (mode === "prepare") return yield* prepareFx(EngineBenchmarkInputSchema.parse(raw));
			if (mode === "profile")
				return yield* profileNativeFx(
					preparedSchema.parse(raw),
					verificationSteps,
					z
						.enum([
							"off",
							"aggregate",
						])
						.parse(process.argv[8] ?? "off"),
					process.argv[9] === "witness",
				);
			return yield* runCycleFx(preparedSchema.parse(raw), mode, boundary, verificationSteps);
		}),
	),
);
await writeFile(process.argv[4], `${JSON.stringify(result)}\n`);
