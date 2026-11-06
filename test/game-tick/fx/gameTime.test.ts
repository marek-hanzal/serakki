import { Effect } from "effect";
import { expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";
import { useGameFx } from "~test/support/useGameFx";

it("advances an empty world by exact fixed steps and wraps a 64-minute cycle", () => {
	const base = createTickFailureTestConfig();
	const checkpoints = [
		{
			time: 720,
			elapsedMs: 32 * 60_000,
		},
		{
			time: 0,
			elapsedMs: 32 * 60_000,
		},
	];
	Effect.runSync(
		Effect.gen(function* () {
			const initial = yield* readRuntimeFx();
			let runtime = initial;
			for (const checkpoint of checkpoints) {
				const before = yield* replayRuntimeStepsFx({
					runtime,
					elapsedMs: checkpoint.elapsedMs - 100,
				});
				expect(before.runtime.time).toBe((checkpoint.time || 1440) - 0.0375);
				const after = yield* advanceRuntimeStepFx(before.runtime);
				expect(after.runtime.time).toBe(checkpoint.time);
				expect(GameTimeSchema.safeParse(after.runtime.time).success).toBe(true);
				expect(after.facts).toEqual([]);
				runtime = after.runtime;
			}
			expect(initial.time).toBe(0);
			expect(runtime.items).toEqual([]);
		}).pipe(
			useGameFx({
				config: {
					...base,
					start: {
						...base.start,
						time: 0,
					},
				},
			}),
		),
	);
});
