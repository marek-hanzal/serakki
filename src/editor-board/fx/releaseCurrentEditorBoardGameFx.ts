import { Effect } from "effect";

import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";

/** Joins disposal of whichever editor game currently owns the process boundary. */
export const releaseCurrentEditorBoardGameFx = EditorBoardGameResource.pipe(
	Effect.flatMap((owner) => owner.releaseCurrentFx),
	Effect.withSpan("releaseCurrentEditorBoardGameFx"),
);
