import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";
import { createSessionFixtureFx } from "~test/engine-worker/support/createSessionFixtureFx";

describe("engine worker automatic cadence", () => {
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
	afterEach(() => vi.useRealTimers());
	it.live("yields a real host turn between accelerated automatic wakes", () =>
		Effect.gen(function* () {
			vi.useRealTimers();
			const fixture = yield* createSessionFixtureFx();
			yield* fixture.commandFx({
				op: "cheat.setSpeedUp",
				payload: {
					enabled: true,
				},
			});
			const before = fixture.execution.readSnapshotFn().sequence;
			yield* fixture.execution.setPlaybackFx(false);
			yield* Effect.promise(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
			yield* fixture.execution.setPlaybackFx(true);
			expect(fixture.execution.readSnapshotFn().sequence - before).toBeLessThan(4);
			expect(fixture.execution.readSnapshotFn().fatal).toBeNull();
		}),
	);
	it.live("manual pause discards elapsed wall time before resuming automatic Tick", () =>
		Effect.gen(function* () {
			const { execution, inspectFx, startFx } = yield* createSessionFixtureFx();
			yield* startFx;
			const paused = yield* inspectFx;
			// Rapid toggles retain only the latest playback intent.
			yield* execution.setPlaybackFx(true);
			yield* execution.setPlaybackFx(false);
			yield* execution.setPlaybackFx(true);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(5000));
			expect(yield* inspectFx).toEqual(paused);
			yield* execution.setPlaybackFx(false);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(99));
			expect(yield* inspectFx).toEqual(paused);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1));
			const after = yield* inspectFx;
			expect(after.state.jobs[0]?.remainingMs).toBe(100);
			expect(after.state.timeOfDayMs).toBe(paused.state.timeOfDayMs + 2_250);
		}),
	);
	it.live("cancels a pending automatic wake during close without reporting a fatal failure", () =>
		Effect.gen(function* () {
			const { execution, startFx } = yield* createSessionFixtureFx();
			yield* startFx;
			yield* execution.setPlaybackFx(false);
			const before = execution.readSnapshotFn().sequence;
			yield* execution.closeFx("discard");
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1000));
			expect(execution.readSnapshotFn().sequence).toBe(before);
			expect(execution.readSnapshotFn().fatal).toBeNull();
		}),
	);
	it.live("schedules individual accelerated steps at five-millisecond wall boundaries", () =>
		Effect.gen(function* () {
			const { execution, commandFx, inspectFx, startFx } = yield* createSessionFixtureFx();
			yield* commandFx({
				op: "cheat.setSpeedUp",
				payload: {
					enabled: true,
				},
			});
			yield* startFx;
			yield* execution.setPlaybackFx(false);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(9));
			const before = yield* inspectFx;
			expect(before.state.jobs[0]?.remainingMs).toBe(100);
			expect(before.state.timeOfDayMs).toBe(43_202_250);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1));
			const after = yield* inspectFx;
			expect(after.state.timeOfDayMs).toBe(43_204_500);
			expect(after.state.jobs).toEqual([]);
			expect(after.state.items.filter((item) => item.itemUid === 2)).toHaveLength(1);
		}),
	);
	it.live("commits one producer outcome on the exact fixed-step completion boundary", () =>
		Effect.gen(function* () {
			const { execution, inspectFx, startFx } = yield* createSessionFixtureFx();
			yield* startFx;
			yield* execution.setPlaybackFx(false);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(199));
			const before = yield* inspectFx;
			expect(before.state.jobs[0]?.remainingMs).toBe(100);
			expect(before.state.items.filter((item) => item.itemUid === 2)).toHaveLength(0);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1));
			const after = yield* inspectFx;
			expect(after.sequence).toBe(before.sequence + 1);
			expect(after.state.jobs).toEqual([]);
			expect(after.state.items.filter((item) => item.itemUid === 2)).toHaveLength(1);
			yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
			expect(
				(yield* inspectFx).state.items.filter((item) => item.itemUid === 2),
			).toHaveLength(1);
		}),
	);
});
