import { Skb2 } from "~/engine-worker/constant/Skb2";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { z } from "zod";
import { match } from "ts-pattern";
import { NodeEngineWasmUrl } from "~/engine-worker/constant/NodeEngineWasmUrl";
import { createWasmGameEngineFx } from "~/engine-worker/fx/createWasmGameEngineFx";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { EngineBenchmarkInputSchema } from "~/serakki-utils/schema/EngineBenchmarkInputSchema";
import { PreparedEngineBenchmarkSchema } from "~/serakki-utils/schema/PreparedEngineBenchmarkSchema";
import { prepareEngineBenchmarkFx } from "~/serakki-utils/fx/prepareEngineBenchmarkFx";
import { runPreparedEngineBenchmarkFx } from "~/serakki-utils/fx/runPreparedEngineBenchmarkFx";
import { summarizeEngineBenchmarkFn } from "~/serakki-utils/fn/summarizeEngineBenchmarkFn";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

type Prepared = PreparedEngineBenchmarkSchema.Type;
const preferences = {
	simpleMode: false,
	cheats: false,
};
const operationValue = {
	op: Skb2.Command["simulation.advance"],
	payload: {
		steps: 1,
	},
	measure: true,
};
const outcome = {
	kind: "ok",
	result: SimulationStepMs,
};
const readReplyFn = (raw: unknown) => {
	const parsed = NativeCommandReplySchema.parse(raw);
	assert.deepEqual(parsed, raw, "Benchmark reader repaired reply");
	assert.deepEqual(parsed.outcome, outcome);
	assert.ok(parsed.coreMs !== undefined);
	return parsed;
};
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
		assert.equal(input.ultra, true, "engine-profile currently owns only the Ultra preset");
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

const loadBindingFx = (backend: "native" | "wasm") =>
	Effect.gen(function* () {
		const at = performance.now();
		if (backend === "native") {
			const binding = yield* loadNativeGameEngineFx(process.argv[5]);
			return {
				binding,
				startup: {
					imageReadMs: 0,
					wasmCompileModuleMs: 0,
					nativeModuleLoadMs: performance.now() - at,
				},
			};
		}
		const bytes = yield* Effect.promise(() =>
			readFile(process.argv[10] ?? fileURLToPath(new URL(NodeEngineWasmUrl))),
		);
		const imageReadMs = performance.now() - at,
			compileAt = performance.now();
		const binding = yield* createWasmGameEngineFx(bytes);
		return {
			binding,
			startup: {
				imageReadMs,
				wasmCompileModuleMs: performance.now() - compileAt,
				nativeModuleLoadMs: 0,
			},
		};
	});
const mode = z
	.enum([
		"prepare",
		"native",
		"wasm",
		"parity",
		"profile",
	])
	.parse(process.argv[2]);
const boundary = z
	.enum([
		"command",
		"snapshot",
	])
	.parse(process.argv[6] ?? "command");
const profileSteps = z.coerce
	.number()
	.int()
	.positive()
	.max(1050)
	.parse(process.argv[7] ?? 30);
const raw: unknown = JSON.parse(await readFile(process.argv[3], "utf8"));
const result = await Effect.runPromise(
	Effect.scoped(
		Effect.gen(function* () {
			if (mode === "prepare")
				return yield* prepareEngineBenchmarkFx(
					EngineBenchmarkInputSchema.parse(raw),
					yield* loadNativeGameEngineFx(process.argv[5]),
				);
			if (mode === "profile")
				return yield* profileNativeFx(
					PreparedEngineBenchmarkSchema.parse(raw),
					profileSteps,
					z
						.enum([
							"off",
							"aggregate",
						])
						.parse(process.argv[8] ?? "off"),
					process.argv[9] === "witness",
				);
			const backend = mode === "wasm" ? "wasm" : "native";
			const loaded = yield* loadBindingFx(backend);
			const counterpart =
				mode === "parity" ? (yield* loadBindingFx("wasm")).binding : undefined;
			return yield* runPreparedEngineBenchmarkFx({
				input: PreparedEngineBenchmarkSchema.parse(raw),
				binding: loaded.binding,
				backend,
				boundary,
				startup: loaded.startup,
				counterpart,
			});
		}),
	),
);
await writeFile(process.argv[4], JSON.stringify(result) + "\n");
