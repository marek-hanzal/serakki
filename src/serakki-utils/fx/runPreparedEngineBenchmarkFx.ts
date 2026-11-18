import { Skb2 } from "~/engine-worker/constant/Skb2";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Effect } from "effect";
import { z } from "zod";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import type { GameEngine } from "~/engine-worker/type/GameEngine";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import type { PreparedEngineBenchmarkSchema } from "~/serakki-utils/schema/PreparedEngineBenchmarkSchema";
import { EngineBenchmarkResultSchema } from "~/serakki-utils/schema/EngineBenchmarkResultSchema";
import { EngineBenchmarkUids } from "~/serakki-utils/constant/EngineBenchmarkUids";
import { summarizeEngineBenchmarkFn } from "~/serakki-utils/fn/summarizeEngineBenchmarkFn";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

export namespace runPreparedEngineBenchmarkFx {
	export interface Startup {
		readonly imageReadMs: number;
		readonly wasmCompileModuleMs: number;
		readonly nativeModuleLoadMs: number;
	}
	export interface Props {
		readonly input: PreparedEngineBenchmarkSchema.Type;
		readonly binding: EngineBinding;
		readonly backend: "native" | "wasm";
		readonly boundary: "command" | "snapshot";
		readonly startup: Startup;
		readonly counterpart?: EngineBinding;
	}
}

const stepsPerBlock = 50,
	warmupSteps = 350,
	measuredSteps = 700;
const emptyWorkFn = () => ({
	moves: 0,
	interactions: 0,
	jobs: 0,
	hits: 0,
});
const workEventSchema = z.object({
	type: z.string(),
});
const counterSchema = z.object({
	counterUid: z.number(),
	previous: z.object({
		value: z.number(),
	}),
	state: z.object({
		value: z.number(),
	}),
});
const readWorkFx = (events: readonly unknown[]) =>
	Effect.sync(() => {
		const work = emptyWorkFn();
		for (const event of events) {
			const { type } = workEventSchema.parse(event);
			work.moves += Number(type === "item:moved");
			work.interactions += Number(type === "item:interacted");
			work.jobs += Number(type === "job:completed");
			if (type === "counter:changed") {
				const counter = counterSchema.parse(event);
				if (counter.counterUid === EngineBenchmarkUids.counters.hits)
					work.hits += Math.max(0, counter.state.value - counter.previous.value);
			}
		}
		return work;
	});

/** Same public SKB2 call on both hosts; schema/inspector/population work stays outside timing. */
export const runPreparedEngineBenchmarkFx = ({
	input,
	binding,
	backend,
	boundary,
	startup,
	counterpart,
}: runPreparedEngineBenchmarkFx.Props) =>
	Effect.gen(function* () {
		const config = prepareGameConfigFn(input.config);
		const materialLines = new Set(
			Object.values(input.config.items).flatMap(
				(item) =>
					item.production?.lines
						.filter((line) => line.input.some((entry) => entry.type === "materials"))
						.map(({ uid }) => uid) ?? [],
			),
		);
		const constructor = {
			config: readCoreGameConfigFn(config),
			preferences: {
				simpleMode: false,
				cheats: false,
			},
			initial: {
				kind: "restore",
				checkpoint: input.checkpoint,
			},
		};
		const constructorBytes = binding.encodeFn(constructor);
		const instance = yield* Effect.acquireRelease(
			Effect.sync(() => {
				const at = performance.now();
				const engine = binding.createFn(constructorBytes);
				return {
					engine,
					instanceCreateMs: performance.now() - at,
				};
			}),
			(value) => Effect.sync(() => value.engine.free()),
		);
		const { engine, instanceCreateMs } = instance;
		const startupValues = {
			...startup,
			instanceCreateMs,
		};
		const startupMs =
			startup.imageReadMs +
			startup.wasmCompileModuleMs +
			startup.nativeModuleLoadMs +
			instanceCreateMs;
		const other =
			counterpart === undefined
				? undefined
				: yield* Effect.acquireRelease(
						Effect.sync(() => counterpart.createFn(counterpart.encodeFn(constructor))),
						(value) => Effect.sync(() => value.free()),
					);
		const readCheckpointFx = (host: EngineBinding, value: GameEngine) =>
			Effect.sync(() => {
				const raw = host.decodeFn(value.snapshot()),
					parsed = CheckpointSchema.parse(raw);
				assert.deepEqual(parsed, raw, "Benchmark checkpoint reader repaired data");
				return parsed;
			});
		const inspectIntegrityFx = (host: EngineBinding, value: GameEngine) =>
			Effect.sync(() => {
				const integrity = host.decodeFn(value.inspectWorld());
				assert.ok(typeof integrity === "object" && integrity !== null);
				assert.equal(
					Object.getOwnPropertyDescriptor(integrity, "worldIntegrity")?.value,
					true,
					"Complete benchmark world integrity",
				);
			});
		const inspectFx = (
			host: EngineBinding,
			value: GameEngine,
			checkpoint: CheckpointSchema.Type,
		) =>
			Effect.gen(function* () {
				yield* inspectIntegrityFx(host, value);
				assert.deepEqual(
					yield* readCheckpointFx(host, value),
					checkpoint,
					"Inspector changed benchmark world",
				);
			});
		assert.deepEqual(
			yield* readCheckpointFx(binding, engine),
			input.checkpoint,
			"Exact common checkpoint restore",
		);
		yield* inspectFx(binding, engine, input.checkpoint);
		if (other && counterpart) {
			assert.deepEqual(yield* readCheckpointFx(counterpart, other), input.checkpoint);
			yield* inspectFx(counterpart, other, input.checkpoint);
		}
		const operation = {
			op: Skb2.Command["simulation.advance"],
			payload: {
				steps: 1,
			},
			measure: true,
		};
		const otherBytes = counterpart?.encodeFn(operation);
		const hashFn = (value: unknown) =>
			createHash("sha256").update(binding.encodeFn(value)).digest("hex");
		const sampleFx = Effect.sync(() => {
			const at = performance.now(),
				bytes = engine.command(binding.encodeFn(operation));
			const raw = binding.decodeFn(bytes);
			let rawCheckpoint: unknown,
				outputBytes = bytes.byteLength;
			if (boundary === "snapshot") {
				const snapshot = engine.snapshot();
				rawCheckpoint = binding.decodeFn(snapshot);
				outputBytes += snapshot.byteLength;
			}
			const wholeMs = performance.now() - at;
			const reply = NativeCommandReplySchema.parse(raw);
			assert.deepEqual(reply, raw, "Benchmark reply reader repaired data");
			assert.deepEqual(reply.outcome, {
				kind: "ok",
				result: SimulationStepMs,
			});
			assert.ok(reply.coreMs !== undefined);
			const checkpoint =
				rawCheckpoint === undefined ? undefined : CheckpointSchema.parse(rawCheckpoint);
			if (checkpoint) assert.deepEqual(checkpoint, rawCheckpoint);
			return {
				reply,
				wholeMs,
				outputBytes,
				checkpoint,
			};
		});
		const coreSamples: number[] = [],
			wholeSamples: number[] = [],
			batchSizes: number[] = [],
			hubBatches: number[] = [];
		const coreBlocks: EngineBenchmarkResultSchema.Type["blocks"] = [],
			wholeBlocks: EngineBenchmarkResultSchema.Type["blocks"] = [];
		const paritySteps = [];
		const work = emptyWorkFn();
		let blockWork = emptyWorkFn(),
			outputBytes = 0,
			checkpoint = input.checkpoint;
		for (let index = 0; index < warmupSteps + measuredSteps; index++) {
			const sample = yield* sampleFx;
			if (sample.checkpoint) checkpoint = sample.checkpoint;
			if (other && counterpart && otherBytes) {
				const raw = counterpart.decodeFn(other.command(otherBytes));
				const compared = NativeCommandReplySchema.parse(raw);
				assert.deepEqual(compared, raw);
				const { coreMs: _firstTime, ...first } = sample.reply,
					{ coreMs: _otherTime, ...second } = compared;
				assert.deepEqual(
					first,
					second,
					input.name + ": complete reply at step " + (index + 1),
				);
				const checkpointBytes = engine.snapshot(),
					otherCheckpointBytes = other.snapshot();
				assert.equal(
					Buffer.compare(checkpointBytes, otherCheckpointBytes),
					0,
					input.name + ": complete checkpoint at step " + (index + 1),
				);
				// The complete SKB2 snapshot is identical before decoding. Validate one
				// copy and retain the independent inspector/readonly proof on both hosts.
				const rawCheckpoint = binding.decodeFn(checkpointBytes);
				checkpoint = CheckpointSchema.parse(rawCheckpoint);
				assert.deepEqual(
					checkpoint,
					rawCheckpoint,
					"Benchmark checkpoint reader repaired data",
				);
				assert.equal(checkpoint.sequence, sample.reply.sequence);
				assert.equal(checkpoint.identityCursor, sample.reply.identityCursor);
				yield* inspectIntegrityFx(binding, engine);
				yield* inspectIntegrityFx(counterpart, other);
				assert.equal(
					Buffer.compare(engine.snapshot(), checkpointBytes),
					0,
					"Native inspector changed checkpoint",
				);
				assert.equal(
					Buffer.compare(other.snapshot(), otherCheckpointBytes),
					0,
					"WASM inspector changed checkpoint",
				);
				paritySteps.push({
					step: index + 1,
					sequence: checkpoint.sequence,
					identityCursor: checkpoint.identityCursor,
					replySha256: hashFn(first),
					checkpointSha256: createHash("sha256").update(checkpointBytes).digest("hex"),
				});
				if ((index + 1) % 100 === 0)
					console.error(
						`${input.name}: full native/WASM parity ${index + 1}/${warmupSteps + measuredSteps}`,
					);
			}
			if (index < warmupSteps) continue;
			assert.ok(sample.reply.coreMs !== undefined);
			coreSamples.push(sample.reply.coreMs);
			wholeSamples.push(sample.wholeMs);
			batchSizes.push(input.cohort.size);
			hubBatches.push(input.cohort.hubs);
			outputBytes += sample.outputBytes;
			const activity = yield* readWorkFx(sample.reply.events);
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
			if (boundary === "command") checkpoint = yield* readCheckpointFx(binding, engine);
			if (input.ultra)
				assert.equal(
					checkpoint.state.items.length +
						checkpoint.state.jobs.filter((job) => materialLines.has(job.productionUid))
							.length,
					input.metadata.items,
					"Ultra material/lifecycle population changed",
				);
			else
				assert.equal(
					checkpoint.state.items.length,
					input.metadata.items,
					"Fixture population changed",
				);
			for (const [samples, blocks] of [
				[
					coreSamples,
					coreBlocks,
				],
				[
					wholeSamples,
					wholeBlocks,
				],
			] as const) {
				const slice = samples.slice(-stepsPerBlock);
				blocks.push({
					...summarizeEngineBenchmarkFn(slice, SimulationStepMs),
					samples: slice,
					batchSizes: batchSizes.slice(-stepsPerBlock),
					hubBatches: hubBatches.slice(-stepsPerBlock),
					items: checkpoint.state.items.length,
					jobs: checkpoint.state.jobs.length,
					work: blockWork,
				});
			}
			blockWork = emptyWorkFn();
			console.error(
				input.name +
					"/" +
					backend +
					"/" +
					boundary +
					": block " +
					coreBlocks.length +
					"/14",
			);
		}
		checkpoint = yield* readCheckpointFx(binding, engine);
		yield* inspectFx(binding, engine, checkpoint);
		const finalCheckpointHash = createHash("sha256").update(engine.snapshot()).digest("hex");
		for (const cycle of [
			coreBlocks.slice(0, 7),
			coreBlocks.slice(7),
		])
			for (const key of [
				"moves",
				"interactions",
				"jobs",
				"hits",
			] as const)
				assert.ok(
					cycle.some((row) => row.work[key] > 0),
					"Inactive " + key + " renewal cycle",
				);
		const resultFx = (
			samples: readonly number[],
			blocks: EngineBenchmarkResultSchema.Type["blocks"],
		) =>
			Effect.sync(() =>
				EngineBenchmarkResultSchema.parse({
					...input.metadata,
					name: input.name,
					description: input.description,
					node: process.version,
					policyMs: SimulationStepMs,
					stepMs: SimulationStepMs,
					startupMs,
					warmupSteps,
					measuredSteps,
					finalCheckpointHash,
					work,
					blocks,
					...summarizeEngineBenchmarkFn(samples, SimulationStepMs),
				}),
			);
		return {
			backend: counterpart === undefined ? backend : "parity",
			boundary,
			startup: startupValues,
			core: yield* resultFx(coreSamples, coreBlocks),
			whole: yield* resultFx(wholeSamples, wholeBlocks),
			adapter: {
				...summarizeEngineBenchmarkFn(wholeSamples, SimulationStepMs),
				samples: wholeSamples,
				bytes: outputBytes,
			},
			over100Count: {
				core: coreSamples.filter((value) => value > 100).length,
				whole: wholeSamples.filter((value) => value > 100).length,
			},
			paritySteps,
			boundaryNote:
				"Whole includes request encode, owned byte ingress, C++ command, reply encode/copy/decode; schema, inspector and population reads are outside. Startup fields are separate from steady-state samples.",
		};
	});
