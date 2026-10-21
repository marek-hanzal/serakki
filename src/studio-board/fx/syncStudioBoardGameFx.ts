import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";

import { StudioBoardGameResource } from "~/studio-board/service/StudioBoardGameResource";

/** Claims and synchronizes the project currently owned by the Studio route. */
export const syncStudioBoardGameFx = Effect.fn("syncStudioBoardGameFx")(
	(project: ProjectPayloadSchema.Type) =>
		StudioBoardGameResource.pipe(Effect.flatMap((owner) => owner.syncFx(project))),
);
