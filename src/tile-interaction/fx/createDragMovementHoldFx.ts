import { Cause, Effect, Exit, Fiber } from "effect";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { holdItemMovementFx } from "~/item-interaction/fx/holdItemMovementFx";
import { releaseItemMovementFx } from "~/item-interaction/fx/releaseItemMovementFx";
import type { ItemMovementHold } from "~/item-interaction/type/ItemMovementHold";

export interface DragMovementHold {
	readonly readyFx: Effect.Effect<ItemMovementHold | null, unknown>;
	/** Joins pending acquisition before releasing; concurrent cleanup joins one attempt. */
	readonly releaseFx: Effect.Effect<void>;
}

/** Owns the asynchronous engine hold across pointer cancellation and drop handoff. */
export const createDragMovementHoldFx = Effect.fn("createDragMovementHoldFx")(function* ({
	game,
	onReleasedFn,
	sourceItem,
}: {
	readonly game: Pick<GameEngine, "runFx" | "reportCriticalFailureFn">;
	readonly onReleasedFn: () => void;
	readonly sourceItem: TileActorItem;
}) {
	const context = yield* Effect.context();
	const acquisition = Effect.runForkWith(context)(
		game
			.runFx(
				holdItemMovementFx({
					itemId: sourceItem.id,
					location: sourceItem.location,
				}),
			)
			.pipe(Effect.catchTag("GameSessionNotRunningError", () => Effect.succeed(null))),
	);
	const readyFx = Effect.gen(function* () {
		const exit = yield* Fiber.await(acquisition);
		if (Exit.isSuccess(exit)) return exit.value;
		// Session shutdown interrupts already admitted commands rather than rejecting admission.
		if (Cause.hasInterruptsOnly(exit.cause)) return null;
		return yield* Effect.failCause(exit.cause);
	});
	const releaseFx = yield* Effect.cached(
		Effect.gen(function* () {
			const hold = yield* readyFx;
			if (hold !== null)
				yield* game
					.runFx(releaseItemMovementFx(hold))
					.pipe(Effect.catchTag("GameSessionNotRunningError", () => Effect.void));
		}).pipe(
			Effect.catchCause((cause) =>
				Cause.hasInterruptsOnly(cause)
					? Effect.void
					: Effect.sync(() => game.reportCriticalFailureFn("game-runtime", cause)),
			),
			Effect.ensuring(Effect.sync(onReleasedFn)),
			Effect.uninterruptible,
		),
	);
	return {
		readyFx,
		releaseFx,
	} satisfies DragMovementHold;
});
