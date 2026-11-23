import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { Context, type Effect, type Scope } from "effect";

import type { StudioProjectHostError } from "~studio/project-authoring/error/StudioProjectHostError";
import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

export namespace StudioProjectHost {
	export interface ServiceStatus {
		readonly type: "ready" | "unavailable";
	}

	export interface Service {
		readonly readServiceStatusFx: Effect.Effect<ServiceStatus, unknown>;
		readonly refreshProjectFx: (
			projectId: string,
			options?: ProjectRepository.RefreshProjectOptions,
		) => Effect.Effect<
			{
				readonly project: ProjectPayloadSchema.Type;
				readonly token?: string;
			},
			ProjectRepositoryError
		>;
		readonly subscribeProjectChangesFx: (
			listenerFn: (projectId: string) => void,
			projectId?: string,
		) => Effect.Effect<void, StudioProjectHostError, Scope.Scope>;
		readonly importJsonDirectoryFx: Effect.Effect<
			ProjectDescriptorSchema.Type | null,
			ProjectRepositoryError
		>;
		readonly openProjectDirectoryFx: (
			root: string,
		) => Effect.Effect<void, ProjectRepositoryError>;
		readonly dismissInvalidProjectFx: (
			root: string,
		) => Effect.Effect<void, ProjectRepositoryError>;
	}
}
/** The desktop project host; only desktop provides it, and its presence is the availability of every native project action. */
export class StudioProjectHost extends Context.Service<
	StudioProjectHost,
	StudioProjectHost.Service
>()("StudioProjectHost") {}
