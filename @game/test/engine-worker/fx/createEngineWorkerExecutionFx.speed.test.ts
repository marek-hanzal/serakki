import { GameplaySpeedUpMultiplier } from "~/simulation-time/constant/GameplaySpeedUpMultiplier";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";
import {
	createSessionFixtureFx,
	createSessionOpenFn,
	createSessionConfigFn,
} from "~test/engine-worker/support/createSessionFixtureFx";

describe("Speed up", () => {
	beforeEach(() =>
		vi.useFakeTimers({
			toFake: [
				"setTimeout",
				"clearTimeout",
				"Date",
				"performance",
			],
		}),
	);
	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});
	it.effect("applies the Worker playback speed without settling on change", () =>
		Effect.gen(function* () {
			const { execution, inspectFx, startFx } = yield* createSessionFixtureFx({
				open: createSessionOpenFn(createSessionConfigFn(1000)),
			});
			yield* startFx;
			yield* execution.setPlaybackFx(false);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
			const normal = yield* inspectFx;
			expect(normal.state.jobs[0]?.remainingMs).toBe(900);
			yield* execution.setSpeedFx(4);
			expect((yield* inspectFx).state.jobs).toEqual(normal.state.jobs);
			for (let step = 0; step < 4; step++)
				yield* Effect.promise(() => vi.advanceTimersByTimeAsync(25));
			expect((yield* inspectFx).state.jobs[0]?.remainingMs).toBe(500);
			yield* execution.setSpeedFx(1);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
			const slowed = yield* inspectFx;
			expect(slowed.state.jobs[0]?.remainingMs).toBe(400);
			yield* execution.setSpeedFx(4);
			expect((yield* inspectFx).state.jobs).toEqual(slowed.state.jobs);
			for (let step = 0; step < 4; step++)
				yield* Effect.promise(() => vi.advanceTimersByTimeAsync(25));
			expect((yield* inspectFx).state.jobs).toEqual([]);
		}),
	);
	it.effect("publishes at accelerated boundaries and discards overdue speed-up debt", () =>
		Effect.gen(function* () {
			const { execution, inspectFx, startFx } = yield* createSessionFixtureFx({
				open: createSessionOpenFn(createSessionConfigFn(1000)),
			});
			yield* execution.setSpeedFx(GameplaySpeedUpMultiplier);
			yield* startFx;
			yield* execution.setPlaybackFx(false);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(3));
			const before = yield* inspectFx;
			expect(before.state.jobs[0]?.remainingMs).toBe(1000);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1));
			const boundary = yield* inspectFx;
			expect(boundary.state.jobs[0]?.remainingMs).toBe(900);
			// One queued wake observes a long host-clock jump; it must execute one step, never replay that debt.
			const delayedClock = vi.spyOn(performance, "now").mockReturnValue(9004);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(4));
			const delayed = yield* inspectFx;
			expect(delayed.state.jobs[0]?.remainingMs).toBe(800);
			expect(delayed.sequence).toBe(before.sequence + 2);
			expect(delayed.state.timeOfDayMs).toBe(before.state.timeOfDayMs + 4_500);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(0));
			expect(yield* inspectFx).toEqual(delayed);
			delayedClock.mockRestore();
			yield* execution.setSpeedFx(1);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
			expect((yield* inspectFx).state.jobs[0]?.remainingMs).toBe(700);
		}),
	);
});
