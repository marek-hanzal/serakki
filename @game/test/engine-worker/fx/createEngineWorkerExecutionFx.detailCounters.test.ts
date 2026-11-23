import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	D,
	createDetailCheckpointFn,
	createDetailConfigFn,
	createDetailExecutionFx,
	readDetailFx,
} from "./createEngineWorkerExecutionFx.detail.test/cppFixture";

// Below the declared Energy UID, so UID order differs from declared-first order.
const foreign = 150;

it("projects a saved Counter its Item does not declare in UID order with only its own bounds", async () => {
	const config = createDetailConfigFn(),
		checkpoint = createDetailCheckpointFn();
	config.counters.push({
		uid: foreign,
		title: "Foreign",
	});
	checkpoint.state.items[0]!.counters![foreign] = {
		value: 2,
		min: -1,
	};
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createDetailExecutionFx(config, checkpoint);
				expect((yield* readDetailFx(fixture.execution)).counters).toEqual([
					{
						uid: foreign,
						value: 2,
						min: -1,
					},
					{
						uid: D.energy,
						value: 3,
						min: 0,
						max: 10,
					},
				]);
			}),
		),
	);
});
