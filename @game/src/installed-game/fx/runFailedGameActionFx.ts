import { Effect } from "effect";
import { match } from "ts-pattern";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { holdWhileClosingFx } from "~/installed-game/fx/holdWhileClosingFx";

/**
 * Runs one failed-bootstrap action with the current sticky receipt of one
 * package; the owner re-checks that exact receipt when the action runs. While
 * native close is requested the route yields to the exit frame.
 */
export const runFailedGameActionFx = Effect.fn("runFailedGameActionFx")(
	(
		packageId: string,
		selectFn: (
			service: GameEngineResourceFx.Service,
		) => (failure: GameEngineResourceFx.BootstrapFailure) => Effect.Effect<void, unknown>,
	) =>
		Effect.gen(function* () {
			const service = yield* GameEngineResourceFx;
			const failure = yield* match(yield* service.currentFx)
				.returnType<Effect.Effect<GameEngineResourceFx.BootstrapFailure, unknown>>()
				.with(
					{
						_tag: "Broken",
					},
					({ error }) => Effect.fail(error),
				)
				.with(
					{
						_tag: "Failed",
					},
					({ failure }) =>
						failure.packageId === packageId
							? Effect.succeed(failure)
							: Effect.fail(new Error("The failed Game belongs to another package.")),
				)
				.otherwise(() => Effect.fail(new Error("No failed Game bootstrap is pending.")));
			return yield* selectFn(service)(failure);
		}).pipe(holdWhileClosingFx),
);
