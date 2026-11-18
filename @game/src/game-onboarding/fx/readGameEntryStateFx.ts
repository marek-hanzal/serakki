import { Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import type { LoadedGameDirectory } from "~/game-catalog/type/LoadedGameDirectory";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { readGameSaveStateFx } from "~/installed-game/fx/readGameSaveStateFx";

/** Entry preflight returns no media capability; its caller may immediately release the package. */
export const readGameEntryStateFx = Effect.fn("readGameEntryStateFx")(function* (
	loaded: LoadedGameDirectory,
	newGame = false,
) {
	if (!newGame) {
		const saved = yield* readGameSaveStateFx({
			saveKey: {
				packageId: loaded.descriptor.packageId,
			},
			version: loaded.payload.version,
		}).pipe(
			// Preview failure leaves ordinary load/recovery in charge; it never clears a save.
			Effect.catchCause((cause) =>
				Option.isSome(readExactCauseFailureFn(cause))
					? Effect.succeed(undefined)
					: Effect.failCause(cause),
			),
		);
		if (saved?.state.entrySeen === true)
			return {
				kind: "skip" as const,
			};
	}
	const preferences = yield* GameOnboardingPreferences;
	const tutorialSeen = yield* preferences.readFx;
	if (tutorialSeen && (loaded.payload.config.meta.introduction?.trim().length ?? 0) === 0)
		return {
			kind: "skip" as const,
		};
	return {
		kind: "welcome" as const,
		tutorialSeen,
	};
});
