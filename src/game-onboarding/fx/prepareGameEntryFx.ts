import { Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import { createGameMediaUrlsFx } from "~/game-catalog/fx/createGameMediaUrlsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import type { GameEntry } from "~/game-onboarding/type/GameEntry";
import { readGameSaveStateFx } from "~/installed-game/fx/readGameSaveStateFx";

/** Holds package media only for the welcome; acquiring the installed Game remains a later action. */
export const prepareGameEntryFx = Effect.fn("prepareGameEntryFx")(function* (
	packageId: string,
	newGame = false,
) {
	const loaded = yield* loadGameDirectoryFx({
		packageId,
	});
	if (!newGame) {
		const saved = yield* readGameSaveStateFx({
			saveKey: {
				packageId: loaded.descriptor.packageId,
			},
			version: loaded.payload.version,
		}).pipe(
			// Failed preview admission leaves ordinary load/recovery in charge; it never clears a save.
			Effect.catchCause((cause) =>
				Option.isSome(readExactCauseFailureFn(cause))
					? Effect.succeed(undefined)
					: Effect.failCause(cause),
			),
		);
		if (saved?.entrySeen === true) return null;
	}
	const preferences = yield* GameOnboardingPreferences;
	const tutorialSeen = yield* preferences.readFx;
	const storage = yield* GameDirectoryStorage;
	const urls = yield* Effect.acquireRelease(
		createGameMediaUrlsFx(loaded, storage),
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
		resolveResourceFn: (reference) =>
			resourceTypes.get(reference.resourceUid) === reference.resourceType
				? urls.getFn(reference.resourceUid)
				: undefined,
	} satisfies GameEntry;
});
