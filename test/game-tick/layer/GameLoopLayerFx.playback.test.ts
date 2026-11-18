import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionFixtureFx } from "~test/game-session/fx/createGameSession.test/fixture";

describe("C++ execution playback intent", () => {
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
	it("retains the latest playback intent and rebases the next wake after a long pause", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { execution, checkpointFx, startFx } = yield* createSessionFixtureFx();
					yield* startFx;
					yield* execution.setPlaybackFx(false);
					yield* execution.setPlaybackFx(true);
					yield* execution.setPlaybackFx(false);
					yield* execution.setPlaybackFx(true);
					const before = yield* checkpointFx;
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(5000));
					expect(yield* checkpointFx).toEqual(before);
					yield* execution.setPlaybackFx(false);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(99));
					expect(yield* checkpointFx).toEqual(before);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1));
					expect((yield* checkpointFx).state.jobs[0]?.remainingMs).toBe(100);
				}),
			),
		);
	});
});
