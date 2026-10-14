import { Context, type Effect } from "effect";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

/** Opening a registered invalid root is an optional native OS action. */
export interface EditorProjectDirectoryHost {
	readonly openProjectDirectoryFx?: (root: string) => Effect.Effect<void, ProjectRepositoryError>;
}
export const EditorProjectDirectoryHost = Context.Reference<EditorProjectDirectoryHost>(
	"EditorProjectDirectoryHost",
	{
		defaultValue: () => ({}),
	},
);
