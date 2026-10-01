import { Effect } from "effect";

import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";

/** Explicitly unavailable repository domains for focused tests outside their ownership. */
export const UnusedEditorProjectRepository = {
	createNoteFx: () => Effect.die("Unexpected editor note create."),
	deleteNoteFx: () => Effect.die("Unexpected editor note delete."),
	deleteProjectFx: () => Effect.die("Unexpected editor project deletion."),
	saveResourceMetadataFx: () => Effect.die("Unexpected editor resource metadata write."),
	deleteResourceFx: () => Effect.die("Unexpected editor resource deletion."),
	listNotesFx: () => Effect.die("Unexpected editor note list."),
	updateNoteFx: () => Effect.die("Unexpected editor note update."),
} satisfies Pick<
	ProjectRepositoryService,
	| "deleteProjectFx"
	| "deleteResourceFx"
	| "saveResourceMetadataFx"
	| "createNoteFx"
	| "deleteNoteFx"
	| "listNotesFx"
	| "updateNoteFx"
>;
