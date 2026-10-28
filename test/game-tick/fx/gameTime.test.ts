import { Effect } from "effect";
import { expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readGameTimeFn } from "~/game-time/fn/readGameTimeFn";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";
import { useGameFx } from "~test/support/useGameFx";

it("advances an empty world through exact phase boundaries and wraps a 64-minute cycle", () => {
	const base = createTickFailureTestConfig();
	const boundaries = [
		{
			time: 90,
			duration: 4,
			before: {
				period: "night",
				phase: "midnight",
			},
			after: {
				period: "night",
				phase: undefined,
			},
		},
		{
			time: 360,
			duration: 12,
			before: {
				period: "night",
				phase: undefined,
			},
			after: {
				period: "day",
				phase: "dawn",
			},
		},
		{
			time: 450,
			duration: 4,
			before: {
				period: "day",
				phase: "dawn",
			},
			after: {
				period: "day",
				phase: undefined,
			},
		},
		{
			time: 720,
			duration: 12,
			before: {
				period: "day",
				phase: undefined,
			},
			after: {
				period: "day",
				phase: "noon",
			},
		},
		{
			time: 810,
			duration: 4,
			before: {
				period: "day",
				phase: "noon",
			},
			after: {
				period: "day",
				phase: undefined,
			},
		},
		{
			time: 1080,
			duration: 12,
			before: {
				period: "day",
				phase: undefined,
			},
			after: {
				period: "night",
				phase: "dusk",
			},
		},
		{
			time: 1170,
			duration: 4,
			before: {
				period: "night",
				phase: "dusk",
			},
			after: {
				period: "night",
				phase: undefined,
			},
		},
		{
			time: 0,
			duration: 12,
			before: {
				period: "night",
				phase: undefined,
			},
			after: {
				period: "night",
				phase: "midnight",
			},
		},
	];
	Effect.runSync(
		Effect.gen(function* () {
			const initial = yield* readRuntimeFx();
			let runtime = initial;
			for (const boundary of boundaries) {
				const before = yield* replayRuntimeStepsFx({
					runtime,
					elapsedMs: boundary.duration * 60_000 - 100,
				});
				expect(before.runtime.time).toBe((boundary.time || 1440) - 0.0375);
				expect(readGameTimeFn(before.runtime.time)).toEqual(boundary.before);
				const after = yield* advanceRuntimeStepFx(before.runtime);
				expect(after.runtime.time).toBe(boundary.time);
				expect(readGameTimeFn(after.runtime.time)).toEqual(boundary.after);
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
