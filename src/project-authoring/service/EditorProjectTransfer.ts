import { Context, type Effect } from "effect";

import type { EditorSourceExportSchema } from "~/project-authoring/schema/EditorSourceExportSchema";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { ProjectDescriptor } from "~/project-authoring/schema/ProjectDescriptorSchema";

export namespace EditorProjectTransfer {
	export interface Service {
		readonly importJsonDirectoryFx?: Effect.Effect<
			ProjectDescriptor | null,
			ProjectRepositoryError
		>;
		readonly importInstalledSerapackFx?: (
			packageId: string,
		) => Effect.Effect<ProjectDescriptor, ProjectRepositoryError>;
		readonly exportJsonDirectoryFx?: (
			projectId: string,
		) => Effect.Effect<EditorSourceExportSchema.Type | null, ProjectRepositoryError>;
	}
}
/** Optional host actions; operation presence is their availability. */
export class EditorProjectTransfer extends Context.Service<
	EditorProjectTransfer,
	EditorProjectTransfer.Service
>()("EditorProjectTransfer") {}
