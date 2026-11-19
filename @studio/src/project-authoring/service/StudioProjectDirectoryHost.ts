import { Context, type Effect } from "effect";
import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

/** Opening a registered invalid root is an optional native OS action. */
export interface StudioProjectDirectoryHost {
	readonly openProjectDirectoryFx?: (root: string) => Effect.Effect<void, ProjectRepositoryError>;
}
export const StudioProjectDirectoryHost = Context.Reference<StudioProjectDirectoryHost>(
	"StudioProjectDirectoryHost",
	{
		defaultValue: () => ({}),
	},
);
