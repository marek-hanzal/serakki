import { Effect } from "effect";
import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";
import type { EditorResourceFilesService } from "~/resource-authoring/service/EditorResourceFiles";

/** Maps a selected fixture File to the exact replacement owned by its test repository. */
export const createTestEditorResourceReplacementFx = (
	readPathFn: (file: File) => string,
	replaceResourceFx: ProjectRepositoryService["replaceResourceFx"],
) =>
	Effect.succeed({
		types: [
			"artwork",
			"image",
			"music",
			"sfx",
		],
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
	} satisfies EditorResourceFilesService);
