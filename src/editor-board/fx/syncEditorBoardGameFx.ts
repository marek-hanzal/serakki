import { Effect } from "effect";

import type { Project } from "~/project-authoring/type/Project";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";

/** Claims and synchronizes the project currently owned by the editor route. */
export const syncEditorBoardGameFx = Effect.fn("syncEditorBoardGameFx")((project: Project) =>
	EditorBoardGameResource.pipe(Effect.flatMap((owner) => owner.syncFx(project))),
);
