import { GameplaySpeedUpMultiplier } from "~/game-cheat/constant/GameplaySpeedUpMultiplier";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createSessionFixtureFx,
	createSessionOpenFn,
	createSessionConfigFn,
} from "~test/game-session/fx/createGameSession.test/fixture";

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
	it("applies the injected speed only while both switches are enabled without settling on toggle", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const open = createSessionOpenFn(createSessionConfigFn(1000));
					open.preferences.cheats = false;
					open.simulation.speedUpMultiplier = 4;
					const { execution, commandFx, checkpointFx, startFx } =
						yield* createSessionFixtureFx({
							open,
						});
					yield* commandFx({
						op: "cheat.setSpeedUp",
						payload: {
							enabled: true,
						},
					});
					yield* startFx;
					yield* execution.setPlaybackFx(false);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
					const disabled = yield* checkpointFx;
					expect(disabled.state.jobs[0]?.remainingMs).toBe(900);
					yield* commandFx({
						op: "session.preferences",
						payload: {
							cheats: true,
							simpleMode: false,
						},
					});
					const enabled = yield* checkpointFx;
					expect(enabled.state.jobs).toEqual(disabled.state.jobs);
					for (let step = 0; step < 4; step++)
						yield* Effect.promise(() => vi.advanceTimersByTimeAsync(25));
					expect((yield* checkpointFx).state.jobs[0]?.remainingMs).toBe(500);
					yield* commandFx({
						op: "cheat.setSpeedUp",
						payload: {
							enabled: false,
						},
					});
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
					const normal = yield* checkpointFx;
					expect(normal.state.jobs[0]?.remainingMs).toBe(400);
					yield* commandFx({
						op: "cheat.setSpeedUp",
						payload: {
							enabled: true,
						},
					});
					expect((yield* checkpointFx).state.jobs).toEqual(normal.state.jobs);
					for (let step = 0; step < 4; step++)
						yield* Effect.promise(() => vi.advanceTimersByTimeAsync(25));
					expect((yield* checkpointFx).state.jobs).toEqual([]);
				}),
			),
		);
	});
	it("publishes at accelerated boundaries and discards overdue speed-up debt", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const open = createSessionOpenFn(createSessionConfigFn(1000));
					open.simulation.speedUpMultiplier = GameplaySpeedUpMultiplier;
					const { execution, commandFx, checkpointFx, startFx } =
						yield* createSessionFixtureFx({
							open,
						});
					yield* commandFx({
						op: "cheat.setSpeedUp",
						payload: {
							enabled: true,
						},
					});
					yield* startFx;
					yield* execution.setPlaybackFx(false);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(3));
					const before = yield* checkpointFx;
					expect(before.state.jobs[0]?.remainingMs).toBe(1000);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1));
					const boundary = yield* checkpointFx;
					expect(boundary.state.jobs[0]?.remainingMs).toBe(900);
					// One queued wake observes a long host-clock jump; it must execute one step, never replay that debt.
					const delayedClock = vi.spyOn(performance, "now").mockReturnValue(9004);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(4));
					const delayed = yield* checkpointFx;
					expect(delayed.state.jobs[0]?.remainingMs).toBe(800);
					expect(delayed.sequence).toBe(before.sequence + 2);
					expect(delayed.state.time).toBeCloseTo(before.state.time + 0.075, 8);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(0));
					expect(yield* checkpointFx).toEqual(delayed);
					delayedClock.mockRestore();
					yield* commandFx({
						op: "cheat.setSpeedUp",
						payload: {
							enabled: false,
						},
					});
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
					expect((yield* checkpointFx).state.jobs[0]?.remainingMs).toBe(700);
				}),
			),
		);
	});
});
