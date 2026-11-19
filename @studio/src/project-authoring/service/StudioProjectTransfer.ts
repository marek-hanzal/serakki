import { Context, type Effect } from "effect";

import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";

export namespace StudioProjectTransfer {
	export interface Service {
		readonly importJsonDirectoryFx?: Effect.Effect<
			ProjectDescriptorSchema.Type | null,
			ProjectRepositoryError
		>;
	}
}
/** Optional host actions; operation presence is their availability. */
export class StudioProjectTransfer extends Context.Service<
	StudioProjectTransfer,
	StudioProjectTransfer.Service
>()("StudioProjectTransfer") {}
