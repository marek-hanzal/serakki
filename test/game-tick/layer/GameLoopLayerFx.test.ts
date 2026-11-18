import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionFixtureFx } from "~test/game-session/fx/createGameSession.test/fixture";

describe("C++ execution automatic cadence", () => {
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
	it("yields a real host turn between accelerated automatic wakes", async () => {
		vi.useRealTimers();
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createSessionFixtureFx();
					yield* fixture.commandFx({
						op: "cheat.setSpeedUp",
						payload: {
							enabled: true,
						},
					});
					const before = fixture.execution.readSnapshotFn().sequence;
					yield* fixture.execution.setPlaybackFx(false);
					yield* Effect.promise(
						() => new Promise<void>((resolve) => setTimeout(resolve, 0)),
					);
					yield* fixture.execution.setPlaybackFx(true);
					expect(fixture.execution.readSnapshotFn().sequence - before).toBeLessThan(4);
					expect(fixture.execution.readSnapshotFn().fatal).toBeNull();
				}),
			),
		);
	});
	it("manual pause discards elapsed wall time before resuming automatic Tick", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { execution, checkpointFx, startFx } = yield* createSessionFixtureFx();
					yield* startFx;
					const paused = yield* checkpointFx;
					yield* execution.setPlaybackFx(true);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(5000));
					expect(yield* checkpointFx).toEqual(paused);
					yield* execution.setPlaybackFx(false);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(99));
					expect(yield* checkpointFx).toEqual(paused);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1));
					const after = yield* checkpointFx;
					expect(after.state.jobs[0]?.remainingMs).toBe(100);
					expect(after.state.time).toBeCloseTo(paused.state.time + 0.0375, 4);
				}),
			),
		);
	});
	it("cancels a pending automatic wake during close without reporting a fatal failure", async () => {
		await Effect.runPromise(
			Effect.scoped(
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
			),
		);
	});
	it("schedules individual accelerated steps at five-millisecond wall boundaries", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { execution, commandFx, checkpointFx, startFx } =
						yield* createSessionFixtureFx();
					yield* commandFx({
						op: "cheat.setSpeedUp",
						payload: {
							enabled: true,
						},
					});
					yield* startFx;
					yield* execution.setPlaybackFx(false);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(9));
					const before = yield* checkpointFx;
					expect(before.state.jobs[0]?.remainingMs).toBe(100);
					expect(before.state.time).toBeCloseTo(720.0375, 8);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1));
					const after = yield* checkpointFx;
					expect(after.state.time).toBeCloseTo(720.075, 8);
					expect(after.state.jobs).toEqual([]);
					expect(after.state.items.filter((item) => item.itemUid === 2)).toHaveLength(1);
				}),
			),
		);
	});
	it("commits one producer outcome on the exact fixed-step completion boundary", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { execution, checkpointFx, startFx } = yield* createSessionFixtureFx();
					yield* startFx;
					yield* execution.setPlaybackFx(false);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(199));
					const before = yield* checkpointFx;
					expect(before.state.jobs[0]?.remainingMs).toBe(100);
					expect(before.state.items.filter((item) => item.itemUid === 2)).toHaveLength(0);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1));
					const after = yield* checkpointFx;
					expect(after.sequence).toBe(before.sequence + 1);
					expect(after.state.jobs).toEqual([]);
					expect(after.state.items.filter((item) => item.itemUid === 2)).toHaveLength(1);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
					expect(
						(yield* checkpointFx).state.items.filter((item) => item.itemUid === 2),
					).toHaveLength(1);
				}),
			),
		);
	});
});
