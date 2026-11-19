import { Effect } from "effect";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import type { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";

/** Maps a selected fixture File to the exact replacement owned by its test repository. */
export const createTestStudioResourceReplacementFx = (
	readPathFn: (file: File) => string,
	replaceResourceFx: ProjectRepository.Service["replaceResourceFx"],
) =>
	Effect.succeed({
		importResourcesFx: () => Effect.die("Unexpected resource import in a replacement fixture."),
		replaceResourceFx: ({ projectId, expectedRevision, resourceUid, title, type, file }) =>
			replaceResourceFx({
				projectId,
				expectedRevision,
				resourceUid,
				resource: {
					uid: resourceUid,
					title,
					type,
					path: readPathFn(file),
					size: file.size,
				},
			}),
	} satisfies StudioResourceFiles.Service);
