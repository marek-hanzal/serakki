import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	ConditionalOutputUids as U,
	createConfig,
	type OutputPath,
} from "./conditionalOutputReplay.test/fixture";

const runFx = (path: OutputPath, steps: readonly number[], markerDuration = 400) =>
	Effect.scoped(
		Effect.gen(function* () {
			const engine = yield* createStartedEngineFixtureFx({
				config: prepareGameConfigFn(createConfig(path, markerDuration)),
			});
			if (path !== "expiry") {
				const owner = engine
					.readCheckpointFn()
					.state.items.find(({ itemUid }) => itemUid === U.producer);
				if (owner === undefined)
					throw new Error("Conditional replay fixture lost its producer.");
				engine.resultFn(engine.startLineFn(owner.id, U.line));
			}
			for (const elapsedMs of steps) engine.resultFn(engine.advanceFn(elapsedMs / 100));
			return engine
				.readCheckpointFn()
				.state.items.map(({ itemUid }) => itemUid)
				.sort((a, b) => a - b);
		}),
	);

it.effect.each<OutputPath>([
	"expiry",
	"line",
])("%s outcome conditions see earlier fixed steps regardless of Tick batching", (path) =>
	Effect.gen(function* () {
		const split = yield* runFx(
			path,
			[
				500,
				200,
			],
		);
		expect(split).toContain(U.result);
		expect(
			yield* runFx(
				path,
				[
					700,
				],
			),
		).toEqual(split);
	}),
);

it.effect("a later one-shot Lifetime attempt sees an earlier Lifetime output", () =>
	Effect.gen(function* () {
		expect(
			yield* runFx(
				"expiry",
				[
					700,
				],
				500,
			),
		).toEqual([
			U.blocker,
			U.result,
		]);
	}),
);
