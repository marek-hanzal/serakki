import { Context, type Effect } from "effect";

import type { StudioSourceExportSchema } from "~/project-authoring/schema/StudioSourceExportSchema";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";

export namespace StudioProjectTransfer {
	export interface Service {
		readonly importJsonDirectoryFx?: Effect.Effect<
			ProjectDescriptorSchema.Type | null,
			ProjectRepositoryError
		>;
		readonly exportJsonDirectoryFx?: (
			projectId: string,
		) => Effect.Effect<StudioSourceExportSchema.Type | null, ProjectRepositoryError>;
	}
}
/** Optional host actions; operation presence is their availability. */
export class StudioProjectTransfer extends Context.Service<
	StudioProjectTransfer,
	StudioProjectTransfer.Service
>()("StudioProjectTransfer") {}
