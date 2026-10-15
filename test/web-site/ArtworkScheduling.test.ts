import { Clock, Effect, Fiber, Random } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { watchCampLightingFx } from "../../web/site/src/home/fx/watchCampLightingFx";
import { selectNextScrollArtworkFx } from "../../web/site/src/scroll-artwork/fx/selectNextScrollArtworkFx";

it.effect("retired camp lighting stops its clock-driven minute updates", () =>
	Effect.gen(function* () {
		const onDaytimeFn = vi.fn();
		const start = new Date(2040, 0, 1, 16, 59).getTime();
		yield* TestClock.setTime(start);
		const fiber = yield* watchCampLightingFx({
			onDaytimeFn,
		}).pipe(Effect.forkChild);
		yield* Effect.yieldNow;
		expect(onDaytimeFn.mock.calls).toEqual([
			[
				true,
			],
		]);
		yield* TestClock.adjust(60_000);
		expect(onDaytimeFn.mock.calls).toEqual([
			[
				true,
			],
			[
				false,
			],
		]);
		yield* Fiber.interrupt(fiber);
		yield* TestClock.adjust(60_000);
		expect(onDaytimeFn).toHaveBeenCalledTimes(2);
		expect(yield* Clock.currentTimeMillis).toBe(start + 120_000);
	}),
);

it.effect(
	"finite artwork visits do not consume injected randomness and repeats select another source",
	() =>
		Effect.gen(function* () {
			const nextDoubleUnsafe = vi.fn(() => 0.99);
			const random: typeof Random.Random.Service = {
				nextDoubleUnsafe,
				nextIntUnsafe: () => 0,
			};
			const variants = [
				{
					source: "first",
				},
				{
					source: "second",
				},
				{
					source: "third",
				},
			];
			const finite = yield* selectNextScrollArtworkFx({
				variants,
				index: 0,
				currentSource: "initial",
				repeatRandomly: false,
			}).pipe(Effect.provideService(Random.Random, random));
			expect(finite).toEqual({
				index: 1,
				artwork: variants[0],
			});
			expect(nextDoubleUnsafe).not.toHaveBeenCalled();
			const repeated = yield* selectNextScrollArtworkFx({
				variants,
				index: 1,
				currentSource: "first",
				repeatRandomly: true,
			}).pipe(Effect.provideService(Random.Random, random));
			expect(repeated).toEqual({
				index: 3,
				artwork: variants[2],
			});
			expect(nextDoubleUnsafe).toHaveBeenCalledOnce();
		}),
);
