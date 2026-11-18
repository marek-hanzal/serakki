import { Effect, Exit } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionFixtureFx } from "./createGameSession.test/fixture";

describe("C++ session first-failure stop", () => {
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
	it("freezes exactly once on an actual autosave failure, stops ticks and retains its first cause", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const failure = new Error("host save failed");
					const { execution, commandFx, checkpointFx, startFx } =
						yield* createSessionFixtureFx({
							persist: true,
							writeSaveFx: () => Effect.fail(failure),
						});
					yield* startFx;
					let notifications = 0;
					const unsubscribe = execution.subscribeFn(() => {
						if (execution.readSnapshotFn().fatal !== null) notifications++;
					});
					try {
						yield* execution.setPlaybackFx(false);
						yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
						const fatal = execution.readSnapshotFn().fatal;
						expect(fatal?.source).toBe("autosave");
						expect(fatal?.cause).toBe(failure);
						execution.freezeFn("presentation", new Error("later"));
						expect(execution.readSnapshotFn().fatal).toBe(fatal);
						expect(notifications).toBe(1);
						const before = yield* checkpointFx;
						yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1000));
						expect(yield* checkpointFx).toEqual(before);
						expect(
							Exit.isFailure(
								yield* Effect.exit(
									commandFx({
										op: "simulation.advance",
										payload: {
											steps: 1,
										},
									}),
								),
							),
						).toBe(true);
						yield* execution.quiesceFx;
						yield* execution.closeFx("discard");
					} finally {
						unsubscribe();
					}
				}),
			),
		);
	});
});
