import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";

/** Publishes canonical data, then synchronizes the latest revision with the still-routed Board. */
export const publishStudioProjectFx = Effect.fn("publishStudioProjectFx")(function* (
	projectId: string,
	command: StudioProjectAtom.Command,
) {
	const projectAtom = StudioProjectAtom(projectId);
	yield* Atom.set(projectAtom, command);
	const project = yield* Atom.get(projectAtom);
	if (project === undefined) return;
	const board = yield* StudioBoardGameResource;
	yield* board.publishFx(project);
});
