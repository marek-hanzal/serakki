import { Effect } from "effect";

import type { EditorProjectTransport } from "~electron/contract/editor/EditorProjectTransport";
import { importEditorSelectedResourceFilesFx } from "~/resource-authoring/fx/importEditorSelectedResourceFilesFx";
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";

/** Imports selected files without crossing IPC with their binary bodies. */
export const importEditorResourceFilesFx = Effect.fn("importEditorResourceFilesFx")(function* ({
	repository,
	request,
}: {
	readonly repository: OwnedEditorProjectRepository;
	readonly request: EditorProjectTransport.ImportResourcesRequest;
}) {
	const result = yield* importEditorSelectedResourceFilesFx({
		files: request.files,
		projectId: request.projectId,
		repository,
		type: request.type,
	});
	return {
		project: result.project,
		resourceUids: result.resources.map(({ uid }) => uid),
	};
});
