import { Context, type Effect } from "effect";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
/** Native source-path admission for replacement; import capabilities need not expose paths. */
export interface EditorResourceSourcePathService {
	readonly readSourcePathFx: (file: File) => Effect.Effect<string, ProjectRepositoryError>;
}
export class EditorResourceSourcePath extends Context.Service<
	EditorResourceSourcePath,
	EditorResourceSourcePathService
>()("EditorResourceSourcePath") {}
