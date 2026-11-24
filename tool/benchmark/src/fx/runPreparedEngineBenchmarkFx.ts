import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { Effect } from "effect";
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
const requiredActivity = [
	"item moved",
	"job completed",
	"benchmark Counter hit",
	"benchmark contact",
];
/** Gameplay activity a later checkpoint of the same World shows against an earlier one. */
const activityFn = (
	before: CheckpointSchema.Type["state"],
	after: CheckpointSchema.Type["state"],
	activity: Set<string>,
) => {
	const earlier = new Map(before.items.map((item) => [item.id, item]));
	const later = new Map(after.items.map((item) => [item.id, item]));
	const raisedFn = (
		previous: CheckpointSchema.Type["state"]["items"][number],
		item: CheckpointSchema.Type["state"]["items"][number],
		counterUid: number,
	) => (item.counters?.[counterUid]?.value ?? 0) > (previous.counters?.[counterUid]?.value ?? 0);
	for (const item of after.items) {
		const previous = earlier.get(item.id);
		if (previous === undefined) continue;
		// Spawns and Replace create fresh identities; only an authored Move relocates a surviving Item here.
		if (!isDeepStrictEqual(previous.location, item.location)) activity.add("item moved");
		if (raisedFn(previous, item, EngineBenchmarkUids.counters.hits))
			activity.add("benchmark Counter hit");
		if (raisedFn(previous, item, EngineBenchmarkUids.counters.contacts))
			activity.add("benchmark contact");
	}
	// An abort retires the owner; a completion leaves it alive with its hits output credited.
	const remaining = new Set(after.jobs.map(({ id }) => id));
	const completed = before.jobs.some(({ id, ownerItemId }) => {
		const previous = earlier.get(ownerItemId);
		const owner = later.get(ownerItemId);
		return (
			!remaining.has(id) &&
			previous !== undefined &&
			owner !== undefined &&
			raisedFn(previous, owner, EngineBenchmarkUids.counters.hits)
		);
	});
	if (completed) activity.add("job completed");
};

/** Time one gameplay tick through the host binding. Validate activity and World admission outside timing. */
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
		/** Restore admission validates the complete World; a refused checkpoint throws. */
		const admitFx = (admitted: CheckpointSchema.Type) =>
			Effect.sync(() =>
				binding
					.createFn(
						binding.encodeFn({
							config: readCoreGameConfigFn(config),
							preferences: {
								simpleMode: false,
							},
							initial: {
								kind: "restore",
								checkpoint: admitted,
							},
						}),
					)
					.free(),
			);

		const operation = {
			op: Skb3.Command["simulation.advance"],
			payload: {
				steps: 1,
			},
		};
		const samples: number[] = [];
		const activity = new Set<string>();
		let observed = checkpoint.state;
		for (let index = 0; index < warmupSteps + measuredSteps; index++) {
			if (index === warmupSteps) observed = (yield* readCheckpointFx).state;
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
			if (samples.length % 50 === 0) {
				const { state } = yield* readCheckpointFx;
				activityFn(observed, state, activity);
				observed = state;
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
		yield* admitFx(yield* readCheckpointFx);
		return summarizeEngineBenchmarkFn(samples);
	});
