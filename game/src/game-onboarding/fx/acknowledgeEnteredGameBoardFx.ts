import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { TutorialSeenAtom } from "~/game-onboarding/atom/TutorialSeenAtom";
import type { Game } from "~/installed-game/type/Game";

/** The installed owner retains accepted entry settlement after this Board's waiter retires. */
export const acknowledgeEnteredGameBoardFx = Effect.fn("acknowledgeEnteredGameBoardFx")(
	(game: Game) =>
		Effect.gen(function* () {
			if (yield* game.acknowledgeEntryFx) yield* Atom.refresh(TutorialSeenAtom);
		}).pipe(Effect.uninterruptible),
);
