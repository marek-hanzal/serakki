import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";

import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";

/** Claims and synchronizes the project currently owned by the editor route. */
export const syncEditorBoardGameFx = Effect.fn("syncEditorBoardGameFx")(
	(project: ProjectPayloadSchema.Type) =>
		EditorBoardGameResource.pipe(Effect.flatMap((owner) => owner.syncFx(project))),
);
