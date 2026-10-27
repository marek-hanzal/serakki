import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { TutorialSeenAtom } from "~/game-onboarding/atom/TutorialSeenAtom";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { RuntimeSaveFx } from "~/game-persistence/service/RuntimeSaveFx";
import { acknowledgeGameEntryFx } from "~/game-runtime/fx/acknowledgeGameEntryFx";
import type { GameSession } from "~/game-session/type/GameSession";

/** The installed Board's accepted acknowledgement settles with its exact Game after retirement. */
export const acknowledgeEnteredGameBoardFx = Effect.fn("acknowledgeEnteredGameBoardFx")(function* (
	game: GameSession,
) {
	const preferences = yield* GameOnboardingPreferences;
	// The accepted Game command retains this read owner after its Board waiter retires.
	const registry = yield* AtomRegistry.AtomRegistry;
	yield* game.runFx(
		Effect.gen(function* () {
			if (!(yield* acknowledgeGameEntryFx())) return;
			// Publish the entry's preference before a later Settings reset can be accepted.
			yield* preferences.writeFx(true).pipe(
				Effect.andThen(
					Atom.refresh(TutorialSeenAtom).pipe(
						Effect.provideService(AtomRegistry.AtomRegistry, registry),
					),
				),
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
