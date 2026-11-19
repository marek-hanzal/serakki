import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { Context, type Effect, type Scope } from "effect";

import type { StudioProjectHostError } from "~studio/project-authoring/error/StudioProjectHostError";
import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

export namespace StudioProjectHost {
	export interface ServiceStatus {
		readonly type: "ready" | "unavailable";
	}

	export interface Service {
		readonly readServiceStatusFx?: Effect.Effect<ServiceStatus, unknown>;
		readonly refreshProjectFx?: (
			projectId: string,
			options?: ProjectRepository.RefreshProjectOptions,
		) => Effect.Effect<
			{
				readonly project: ProjectPayloadSchema.Type;
				readonly token?: string;
			},
			ProjectRepositoryError
		>;
		readonly subscribeProjectChangesFx?: (
			listenerFn: (projectId: string) => void,
			projectId?: string,
		) => Effect.Effect<void, StudioProjectHostError, Scope.Scope>;
	}
}
/** Optional host actions; operation presence is their availability. */
export class StudioProjectHost extends Context.Service<
	StudioProjectHost,
	StudioProjectHost.Service
>()("StudioProjectHost") {}
