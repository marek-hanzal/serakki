import { Effect } from "effect";

import type { StudioProjectTransport } from "~studio/project-authoring/type/StudioProjectTransport";
import { importStudioSelectedResourceFilesFx } from "~studio/resource-authoring/fx/importStudioSelectedResourceFilesFx";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";

/** Imports selected files without crossing IPC with their binary bodies. */
export const importStudioResourceFilesFx = Effect.fn("importStudioResourceFilesFx")(function* ({
	repository,
	request,
}: {
	readonly repository: OwnedStudioProjectRepository;
	readonly request: StudioProjectTransport.ImportResourcesRequest;
}) {
	const result = yield* importStudioSelectedResourceFilesFx({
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
