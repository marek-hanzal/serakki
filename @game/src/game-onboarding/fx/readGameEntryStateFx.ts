import { Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import type { LoadedGameDirectory } from "~/game-catalog/type/LoadedGameDirectory";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { readGameSaveStateFx } from "~/installed-game/fx/readGameSaveStateFx";

/**
 * A Current save skips entry; otherwise the `tutorialSeen` preference decides whether tutorial pages
 * precede the letter. Entry preflight returns no media capability; its caller may immediately release
 * the package.
 */
export const readGameEntryStateFx = Effect.fn("readGameEntryStateFx")(function* (
	loaded: LoadedGameDirectory,
	newGame = false,
) {
	if (!newGame) {
		const current = yield* readGameSaveStateFx({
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
		if (current !== undefined)
			return {
				kind: "skip" as const,
			};
	}
	const { tutorialSeen } = yield* (yield* PlayerPreferences).readFx;
	if (tutorialSeen && (loaded.payload.config.meta.introduction?.trim().length ?? 0) === 0)
		return {
			kind: "skip" as const,
		};
	return {
		kind: "welcome" as const,
		tutorialSeen,
	};
});
