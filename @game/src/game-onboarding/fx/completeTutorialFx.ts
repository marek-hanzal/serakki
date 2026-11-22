import { Effect } from "effect";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";

/** Entering the world from entry marks the tutorial complete; a lost write only shows the tutorial again and never blocks entering. */
export const completeTutorialFx = Effect.fn("completeTutorialFx")(function* () {
	yield* (yield* PlayerPreferences)
		.updateFx({
			tutorialSeen: true,
		})
		.pipe(
			Effect.catchCause((cause) =>
				Effect.logWarning("Tutorial completion preference write failed.", cause),
			),
		);
});
