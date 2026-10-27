import { Effect } from "effect";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { RuntimeSaveFx } from "~/game-persistence/service/RuntimeSaveFx";
import { acknowledgeGameEntryFx } from "~/game-runtime/fx/acknowledgeGameEntryFx";
import type { GameSession } from "~/game-session/type/GameSession";

/** The installed Board's accepted acknowledgement settles with its exact Game after retirement. */
export const acknowledgeEnteredGameBoardFx = Effect.fn("acknowledgeEnteredGameBoardFx")(function* (
	game: GameSession,
) {
	const preferences = yield* GameOnboardingPreferences;
	yield* game.runFx(
		Effect.gen(function* () {
			if (!(yield* acknowledgeGameEntryFx())) return;
			// Publish the entry's preference before a later Settings reset can be accepted.
			yield* preferences
				.writeFx(true)
				.pipe(
					Effect.catchCause((cause) =>
						Effect.logWarning("Game entry preference acknowledgement failed.", cause),
					),
				);
			yield* RuntimeSaveFx.pipe(
				Effect.flatMap((save) => save.flush),
				Effect.onError((cause) => Effect.sync(() => game.failStopFn("autosave", cause))),
			);
		}).pipe(Effect.uninterruptible),
	);
});
