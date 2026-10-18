import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";

/** Publishes canonical data, then synchronizes the latest revision with the still-routed Board. */
export const publishEditorProjectFx = Effect.fn("publishEditorProjectFx")(function* (
	projectId: string,
	command: EditorProjectAtom.Command,
) {
	const projectAtom = EditorProjectAtom(projectId);
	yield* Atom.set(projectAtom, command);
	const project = yield* Atom.get(projectAtom);
	if (project === undefined) return;
	const board = yield* EditorBoardGameResource;
	yield* board.publishFx(project);
});
