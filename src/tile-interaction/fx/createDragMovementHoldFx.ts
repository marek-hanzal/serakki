import { Cause, Effect, Fiber, Option } from "effect";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { holdItemMovementFx } from "~/item-interaction/fx/holdItemMovementFx";
import { releaseItemMovementFx } from "~/item-interaction/fx/releaseItemMovementFx";
import type { ItemMovementHold } from "~/item-interaction/type/ItemMovementHold";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameSessionNotRunningError } from "~/game-session/error/GameSessionNotRunningError";

export interface DragMovementHold {
	/** Acquisition owns failure reporting once; consumers only observe a usable hold or null. */
	readonly readyFx: Effect.Effect<ItemMovementHold | null>;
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
	const reportFailureFx = (cause: Cause.Cause<unknown>) =>
		Effect.sync(() => {
			if (Cause.hasInterruptsOnly(cause)) return;
			const failure = readExactCauseFailureFn(cause);
			if (Option.isSome(failure) && failure.value instanceof GameSessionNotRunningError)
				return;
			game.reportCriticalFailureFn("game-runtime", cause);
		});
	const acquisition = Effect.runForkWith(context)(
		game
			.runFx(
				holdItemMovementFx({
					itemId: sourceItem.id,
					location: sourceItem.location,
				}),
			)
			.pipe(Effect.catchCause((cause) => reportFailureFx(cause).pipe(Effect.as(null)))),
	);
	const readyFx = Fiber.join(acquisition);
	const releaseFx = yield* Effect.cached(
		Effect.gen(function* () {
			const hold = yield* readyFx;
			if (hold !== null) yield* game.runFx(releaseItemMovementFx(hold));
		}).pipe(
			Effect.catchCause(reportFailureFx),
			Effect.ensuring(Effect.sync(onReleasedFn)),
			Effect.uninterruptible,
		),
	);
	return {
		readyFx,
		releaseFx,
	} satisfies DragMovementHold;
});
