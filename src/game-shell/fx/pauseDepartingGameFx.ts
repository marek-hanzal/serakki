import { Cause, Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameSessionNotRunningError } from "~/game-session/error/GameSessionNotRunningError";
import type { GameSession } from "~/game-session/type/GameSession";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";

/** A committed Board leave pauses its exact session; completed disposal has already stopped it. */
export const pauseDepartingGameFx = Effect.fn("pauseDepartingGameFx")((game: GameSession) =>
	game.runFx(GameLoopFx.pipe(Effect.flatMap((loop) => loop.pause))).pipe(
		Effect.catchCause((cause) =>
			Effect.sync(() => {
				if (Cause.hasInterruptsOnly(cause)) return;
				const failure = readExactCauseFailureFn(cause);
				if (Option.isSome(failure) && failure.value instanceof GameSessionNotRunningError)
					return;
				game.failStopFn("ui", cause);
			}),
		),
	),
);
