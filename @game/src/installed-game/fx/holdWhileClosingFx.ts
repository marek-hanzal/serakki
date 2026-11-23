import { Effect } from "effect";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { waitForActiveViewTransitionFx } from "~/routing/fx/waitForActiveViewTransitionFx";

/**
 * Lets the entering route finish its native transition, settles one lifecycle
 * action, then keeps its route pending while native close is requested, so it
 * never continues to a successor or error route; the exit frame navigation
 * supersedes it.
 */
export const holdWhileClosingFx = Effect.fn("holdWhileClosingFx")(
	<A, E, R>(actionFx: Effect.Effect<A, E, R>) =>
		waitForActiveViewTransitionFx().pipe(
			Effect.andThen(Effect.exit(actionFx)),
			Effect.tap(() =>
				Effect.flatMap(GameEngineResourceFx, (service) => service.closingFx).pipe(
					Effect.flatMap((closing) => (closing ? Effect.never : Effect.void)),
				),
			),
			Effect.flatten,
		),
);
