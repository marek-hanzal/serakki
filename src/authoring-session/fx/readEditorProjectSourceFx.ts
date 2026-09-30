import { Effect } from "effect";

import { publishEditorProjectFx } from "~/authoring-session/fx/publishEditorProjectFx";
import { readProjectFx } from "~/project-authoring/fx/readProjectFx";

/** Rereads and publishes ordinary source without discarding drafts or retiring their generation. */
export const readEditorProjectSourceFx = Effect.fn("readEditorProjectSourceFx")(function* (
	projectId: string,
) {
	const project = yield* readProjectFx({
		projectId,
	});
	// A later commit must connect to this revision even when invalidation has not arrived yet.
	yield* publishEditorProjectFx(projectId, {
		project,
	});
	return project;
});
