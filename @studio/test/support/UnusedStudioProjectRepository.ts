import { Effect } from "effect";

import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

/** Explicitly unavailable repository domains for focused tests outside their ownership. */
export const UnusedStudioProjectRepository = {
	awaitProjectIdleFx: () => Effect.die("Unexpected Studio project idle wait."),
	createNoteFx: () => Effect.die("Unexpected Studio note create."),
	deleteNoteFx: () => Effect.die("Unexpected Studio note delete."),
	deleteProjectFx: () => Effect.die("Unexpected Studio project deletion."),
	saveResourceMetadataFx: () => Effect.die("Unexpected Studio resource metadata write."),
	deleteResourceFx: () => Effect.die("Unexpected Studio resource deletion."),
	deleteResourcesFx: () => Effect.die("Unexpected Studio resource deletion."),
	listNotesFx: () => Effect.die("Unexpected Studio note list."),
	updateNoteFx: () => Effect.die("Unexpected Studio note update."),
} satisfies Pick<
	ProjectRepository.Service,
	| "awaitProjectIdleFx"
	| "deleteProjectFx"
	| "deleteResourceFx"
	| "deleteResourcesFx"
	| "saveResourceMetadataFx"
	| "createNoteFx"
	| "deleteNoteFx"
	| "listNotesFx"
	| "updateNoteFx"
>;
