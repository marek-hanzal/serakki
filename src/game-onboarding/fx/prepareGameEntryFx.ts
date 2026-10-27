import { Effect } from "effect";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import { createGameMediaUrlsFx } from "~/game-catalog/fx/createGameMediaUrlsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import type { GameEntry } from "~/game-onboarding/type/GameEntry";

/** Holds package media only for the welcome; acquiring the installed Game remains a later action. */
export const prepareGameEntryFx = Effect.fn("prepareGameEntryFx")(function* (packageId: string) {
	const preferences = yield* GameOnboardingPreferences;
	const tutorialSeen = yield* preferences.readFx;
	const loaded = yield* loadGameDirectoryFx({
		packageId,
	});
	const storage = yield* GameDirectoryStorage;
	const urls = yield* Effect.acquireRelease(
		createGameMediaUrlsFx(loaded, storage),
		(lease) => lease.releaseFx,
	);
	const config = prepareGameConfigFn(loaded.payload.config);
	return {
		config,
		tutorialSeen,
		...(config.resources.hero === undefined
			? {}
			: {
					hero: urls.getFn(config.resources.hero),
				}),
	} satisfies GameEntry;
});
