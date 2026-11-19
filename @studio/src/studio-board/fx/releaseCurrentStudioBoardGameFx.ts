import { Effect } from "effect";

import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";

/** Joins disposal of whichever Studio game currently owns the process boundary. */
export const releaseCurrentStudioBoardGameFx = StudioBoardGameResource.pipe(
	Effect.flatMap((owner) => owner.releaseCurrentFx),
	Effect.withSpan("releaseCurrentStudioBoardGameFx"),
);
