import { Effect } from "effect";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import { createGameMediaUrlsFx } from "~/game-catalog/fx/createGameMediaUrlsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readGameEntryStateFx } from "~/game-onboarding/fx/readGameEntryStateFx";
import type { GameEntry } from "~/game-onboarding/type/GameEntry";

/** Holds package media only for the welcome; acquiring the installed Game remains a later action. */
export const prepareGameEntryFx = Effect.fn("prepareGameEntryFx")(function* (
	packageId: string,
	newGame = false,
) {
	const loaded = yield* loadGameDirectoryFx({
		packageId,
	});
	const state = yield* readGameEntryStateFx(loaded, newGame);
	if (state.kind === "skip") return null;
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
		tutorialSeen: state.tutorialSeen,
		resolveResourceFn: (reference) =>
			resourceTypes.get(reference.resourceUid) === reference.resourceType
				? urls.getFn(reference.resourceUid)
				: undefined,
	} satisfies GameEntry;
});
