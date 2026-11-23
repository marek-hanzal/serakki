import { Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import { createGameMediaUrlsFx } from "~/game-catalog/fx/createGameMediaUrlsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameEntry } from "~/game-onboarding/type/GameEntry";
import { readGameSaveStateFx } from "~/installed-game/fx/readGameSaveStateFx";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";

/**
 * A Current save skips entry (`null`); otherwise the `tutorialSeen` preference decides whether
 * tutorial pages precede the letter. Holds package media only for the welcome; acquiring the
 * installed Game remains a later action.
 */
export const prepareGameEntryFx = Effect.fn("prepareGameEntryFx")(function* (
	packageId: string,
	newGame = false,
) {
	const loaded = yield* loadGameDirectoryFx({
		packageId,
	});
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
		if (current !== undefined) return null;
	}
	const { tutorialSeen } = yield* (yield* PlayerPreferences).readFx;
	const hasLetter = (loaded.payload.config.meta.introduction?.trim().length ?? 0) > 0;
	if (tutorialSeen && !hasLetter) return null;
	const urls = yield* Effect.acquireRelease(
		createGameMediaUrlsFx(loaded.payload.resources),
		(lease) => lease.releaseFx,
	);
	const config = prepareGameConfigFn(loaded.payload.config);
	const resourceTypes = new Map(
		loaded.payload.resources.map(({ uid, type }) => [
			uid,
			type,
		]),
	);
	return {
		config,
		tutorialSeen,
		hasLetter,
		resolveResourceFn: (reference) =>
			resourceTypes.get(reference.resourceUid) === reference.resourceType
				? urls.getFn(reference.resourceUid)
				: undefined,
	} satisfies GameEntry;
});
