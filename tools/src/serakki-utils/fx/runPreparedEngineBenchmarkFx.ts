import { Skb2 } from "~/engine-worker/constant/Skb2";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Effect } from "effect";
import { z } from "zod";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import type { PreparedEngineBenchmarkSchema } from "~tools/serakki-utils/schema/PreparedEngineBenchmarkSchema";
import { EngineBenchmarkResultSchema } from "~tools/serakki-utils/schema/EngineBenchmarkResultSchema";
import { EngineBenchmarkUids } from "~tools/serakki-utils/constant/EngineBenchmarkUids";
import { summarizeEngineBenchmarkFn } from "~tools/serakki-utils/fn/summarizeEngineBenchmarkFn";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

export namespace runPreparedEngineBenchmarkFx {
	export interface Props {
		readonly input: PreparedEngineBenchmarkSchema.Type;
		readonly binding: EngineBinding;
		readonly boundary: "command" | "snapshot";
		readonly nativeModuleLoadMs: number;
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

/** Measures the native SKB2 call with schema, inspection and population reads outside timing. */
export const runPreparedEngineBenchmarkFx = ({
	input,
	binding,
	boundary,
	nativeModuleLoadMs,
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
		const startupMs = nativeModuleLoadMs + instanceCreateMs;
		const readCheckpointFx = Effect.sync(() => {
			const raw = binding.decodeFn(engine.snapshot()),
				parsed = CheckpointSchema.parse(raw);
			assert.deepEqual(parsed, raw, "Benchmark checkpoint reader repaired data");
			return parsed;
		});
		const inspectFx = (checkpoint: CheckpointSchema.Type) =>
			Effect.gen(function* () {
				const integrity = binding.decodeFn(engine.inspectWorld());
				assert.ok(typeof integrity === "object" && integrity !== null);
				assert.equal(
					Object.getOwnPropertyDescriptor(integrity, "worldIntegrity")?.value,
					true,
					"Complete benchmark world integrity",
				);
				assert.deepEqual(
					yield* readCheckpointFx,
					checkpoint,
					"Inspector changed benchmark world",
				);
			});
		assert.deepEqual(
			yield* readCheckpointFx,
			input.checkpoint,
			"Exact common checkpoint restore",
		);
		yield* inspectFx(input.checkpoint);
		const operation = {
			op: Skb2.Command["simulation.advance"],
			payload: {
				steps: 1,
			},
			measure: true,
		};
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
		const work = emptyWorkFn();
		let blockWork = emptyWorkFn(),
			outputBytes = 0,
			checkpoint = input.checkpoint;
		for (let index = 0; index < warmupSteps + measuredSteps; index++) {
			const sample = yield* sampleFx;
			if (sample.checkpoint) checkpoint = sample.checkpoint;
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
			if (boundary === "command") checkpoint = yield* readCheckpointFx;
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
			console.error(`${input.name}/${boundary}: block ${coreBlocks.length}/14`);
		}
		checkpoint = yield* readCheckpointFx;
		yield* inspectFx(checkpoint);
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
			boundary,
			startup: {
				nativeModuleLoadMs,
				instanceCreateMs,
			},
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
			boundaryNote:
				"Whole includes request encode, owned byte ingress, C++ command, reply encode/copy/decode; schema, inspector and population reads are outside. Startup fields are separate from steady-state samples.",
		};
	});
