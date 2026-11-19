import { Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { ProjectCatalogEmptyRemovals } from "~studio/project-authoring/constant/ProjectCatalogEmptyRemovals";
import { ProjectCatalogRemovalIntentsAtom } from "~studio/project-authoring/atom/ProjectCatalogRemovalIntentsAtom";
import { ProjectCatalogReadAtom } from "~studio/project-authoring/atom/ProjectCatalogReadAtom";

/**
 * Only a published native read can acknowledge its captured removal intents.
 * Retired reads cannot clear newer intent; failed reloads retain the last list and tombstones.
 */
export const ProjectCatalogRemovalsAtom = Atom.make((get) => {
	const removals = get(ProjectCatalogRemovalIntentsAtom);
	const snapshot = Option.getOrUndefined(AsyncResult.value(get(ProjectCatalogReadAtom)));
	return snapshot?.acknowledgedRemovals === removals.identity
		? ProjectCatalogEmptyRemovals
		: removals;
}).pipe(Atom.keepAlive);
