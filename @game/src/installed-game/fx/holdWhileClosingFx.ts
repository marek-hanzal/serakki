import { Effect } from "effect";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

/**
 * Settles one lifecycle action, then keeps its route pending while native close
 * is requested, so it never continues to a successor or error route; the exit
 * frame navigation supersedes it.
 */
export const holdWhileClosingFx = Effect.fn("holdWhileClosingFx")(
	<A, E, R>(actionFx: Effect.Effect<A, E, R>) =>
		Effect.exit(actionFx).pipe(
			Effect.tap(() =>
				Effect.flatMap(GameEngineResourceFx, (service) => service.closingFx).pipe(
					Effect.flatMap((closing) => (closing ? Effect.never : Effect.void)),
				),
			),
			Effect.flatten,
		),
);
