import assert from "node:assert/strict";
import { Effect } from "effect";
import { z } from "zod";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { EngineBenchmarkUids } from "~benchmark/constant/EngineBenchmarkUids";
import { summarizeEngineBenchmarkFn } from "~benchmark/fn/summarizeEngineBenchmarkFn";
import type { EngineBenchmarkInputSchema } from "~benchmark/schema/EngineBenchmarkInputSchema";

const warmupSteps = 350;
const measuredSteps = 700;
const eventSchema = z.object({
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
const requiredActivity = [
	"item:moved",
	"item:interacted",
	"job:completed",
	"benchmark Counter hit",
];

/** Time one gameplay tick through the host binding. Validate activity and World integrity outside timing. */
export const runPreparedEngineBenchmarkFx = (
	input: EngineBenchmarkInputSchema.Type,
	checkpoint: CheckpointSchema.Type,
	binding: EngineBinding,
) =>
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
		const engine = yield* Effect.acquireRelease(
			Effect.sync(() =>
				binding.createFn(
					binding.encodeFn({
						config: readCoreGameConfigFn(config),
						preferences: {
							simpleMode: false,
							cheats: false,
						},
						initial: {
							kind: "restore",
							checkpoint,
						},
					}),
				),
			),
			(engine) => Effect.sync(() => engine.free()),
		);
		const readCheckpointFx = Effect.sync(() => {
			const raw = binding.decodeFn(
				engine.query(
					binding.encodeFn({
						op: Skb3.Query["checkpoint.save"],
						payload: {},
					}),
				),
			);
			const parsed = CheckpointSchema.parse(raw);
			assert.deepEqual(parsed, raw, "Benchmark checkpoint reader repaired data");
			return parsed;
		});
		const inspectFx = (expected: CheckpointSchema.Type) =>
			Effect.gen(function* () {
				const integrity = binding.decodeFn(engine.inspectWorld());
				assert.ok(typeof integrity === "object" && integrity !== null);
				assert.equal(
					Object.getOwnPropertyDescriptor(integrity, "worldIntegrity")?.value,
					true,
					"Complete benchmark world integrity",
				);
				assert.deepEqual(yield* readCheckpointFx, expected, "Inspector changed benchmark world");
			});
		yield* inspectFx(checkpoint);

		const operation = {
			op: Skb3.Command["simulation.advance"],
			payload: {
				steps: 1,
			},
		};
		const samples: number[] = [];
		const activity = new Set<string>();
		for (let index = 0; index < warmupSteps + measuredSteps; index++) {
			const started = performance.now();
			const raw = binding.decodeFn(engine.command(binding.encodeFn(operation)));
			const elapsed = performance.now() - started;
			const reply = NativeCommandReplySchema.parse(raw);
			assert.deepEqual(reply, raw, "Benchmark reply reader repaired data");
			assert.deepEqual(reply.outcome, {
				kind: "ok",
				result: SimulationStepMs,
			});
			if (index < warmupSteps) continue;

			samples.push(elapsed);
			for (const event of reply.events) {
				const { type } = eventSchema.parse(event);
				activity.add(type);
				if (type === "counter:changed") {
					const { counterUid, previous, state } = counterSchema.parse(event);
					if (counterUid === EngineBenchmarkUids.counters.hits && state.value > previous.value)
						activity.add("benchmark Counter hit");
				}
			}
			if (samples.length % 50 === 0) {
				const { state } = yield* readCheckpointFx;
				const paidItems = input.ultra
					? state.jobs.filter((job) => materialLines.has(job.productionUid)).length
					: 0;
				assert.equal(
					state.items.length + paidItems,
					checkpoint.state.items.length,
					"Benchmark population changed",
				);
			}
			if (samples.length % (measuredSteps / 2) === 0) {
				for (const name of requiredActivity)
					assert.ok(activity.has(name), `Inactive ${name} in measured half`);
				activity.clear();
			}
		}
		yield* inspectFx(yield* readCheckpointFx);
		return summarizeEngineBenchmarkFn(samples);
	});
