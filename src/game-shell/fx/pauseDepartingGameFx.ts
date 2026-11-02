import { Cause, Effect } from "effect";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";

/** Route retirement pauses the captured session even when a successor Board has already mounted. */
export const pauseDepartingGameFx = Effect.fn("pauseDepartingGameFx")(
	(game: Pick<GameWorkerClient, "setPauseReasonFn" | "getStatusFn" | "failStopFn">) =>
		Effect.tryPromise(() => game.setPauseReasonFn("route", true)).pipe(
			Effect.catchCause((cause) =>
				Effect.sync(() => {
					if (Cause.hasInterruptsOnly(cause)) return;
					const lifecycle = game.getStatusFn().lifecycle;
					if (lifecycle === "closed" || lifecycle === "closing" || lifecycle === "frozen")
						return;
					game.failStopFn("presentation", cause);
				}),
			),
		),
);
