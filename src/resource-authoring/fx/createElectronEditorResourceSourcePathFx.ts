import { Effect } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { EditorResourceSourcePathService } from "~/resource-authoring/service/EditorResourceSourcePath";
/** Resolves selected native path identity only during replacement admission. */
export const createElectronEditorResourceSourcePathFx = (
	readApiFn: () => SerakkiElectronApi.Api["file"],
) =>
	Effect.succeed<EditorResourceSourcePathService>({
		readSourcePathFx: (file) =>
			Effect.try({
				try: () => readApiFn().readPathFn(file),
				catch: (cause) =>
					new ProjectRepositoryError({
						operation: "replace-resource",
						message: "The selected resource source path could not be read.",
						cause,
					}),
			}),
	});
