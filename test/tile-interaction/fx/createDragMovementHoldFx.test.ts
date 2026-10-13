import { Deferred, Effect, Fiber } from "effect";
import { expect, it, vi } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { createDragMovementHoldFx } from "~/tile-interaction/fx/createDragMovementHoldFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { configFn, locationFn } from "~test/item-interaction/fx/ItemMovementHold.test/fixture";
import { item } from "./MainDragController.test/actors";

it.each([
	"stationary",
	"moved",
	"disposed",
] as const)("joins cancellation behind pending engine acquisition (%s)", async (mode) => {
	const moved = mode === "moved";
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const session = yield* createGameSessionFx({
					config: prepareGameConfigFn(configFn()),
					startPaused: true,
				});
				yield* Effect.addFinalizer(() => session.disposeWithoutSaveFx.pipe(Effect.orDie));
				const source = yield* session.runFx(
					spawnItemFx({
						id: item.id,
						itemUid: "source",
						location: locationFn(0),
					}),
				);
				const entered = yield* Deferred.make<void>();
				const resume = yield* Deferred.make<void>();
				const blocker = yield* session
					.runFx(
						modifyRuntimeFx((runtime) =>
							Effect.gen(function* () {
								yield* Deferred.succeed(entered, undefined);
								yield* Deferred.await(resume);
								return [
									undefined,
									moved
										? {
												...runtime,
												items: runtime.items.map((candidate) =>
													candidate.id === source.id
														? {
																...candidate,
																location: locationFn(1),
															}
														: candidate,
												),
											}
										: runtime,
								] as const;
							}),
						),
					)
					.pipe(Effect.forkChild);
				yield* Deferred.await(entered);
				const reportCriticalFailureFn = vi.fn();
				const onReleasedFn = vi.fn();
				const hold = yield* createDragMovementHoldFx({
					game: {
						...session,
						reportCriticalFailureFn,
					},
					onReleasedFn,
					sourceItem: {
						...item,
						revision: source.revision,
						location: locationFn(0),
					},
				});
				const cancelled = yield* hold.releaseFx.pipe(Effect.forkChild);
				yield* Effect.yieldNow;
				expect(onReleasedFn).not.toHaveBeenCalled();
				if (mode === "disposed") {
					yield* session.disposeWithoutSaveFx;
					yield* Fiber.await(blocker);
				} else {
					yield* Deferred.succeed(resume, undefined);
					yield* Fiber.join(blocker);
				}
				yield* Fiber.join(cancelled);
				yield* hold.releaseFx;
				const acquired = yield* hold.readyFx;
				expect(acquired === null).toBe(mode !== "stationary");
				expect(session.getSnapshotFn().items[0]?.movementHoldId).toBeUndefined();
				expect(session.getSnapshotFn().items[0]?.location).toEqual(
					locationFn(moved ? 1 : 0),
				);
				expect(onReleasedFn).toHaveBeenCalledOnce();
				expect(reportCriticalFailureFn).not.toHaveBeenCalled();
			}),
		).pipe(Effect.timeout(2000)),
	);
});
