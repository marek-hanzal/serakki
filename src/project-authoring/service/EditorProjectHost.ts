import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { Context, type Effect, type Scope } from "effect";

import type { EditorProjectHostError } from "~/project-authoring/error/EditorProjectHostError";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { Project } from "~/project-authoring/type/Project";

export namespace EditorProjectHost {
	export type ServiceStatus =
		| {
				readonly type: "ready";
		  }
		| {
				readonly type: "unavailable";
				readonly message: string;
		  };

	export interface Service {
		readonly readServiceStatusFx?: Effect.Effect<ServiceStatus, EditorProjectHostError>;
		readonly refreshProjectFx?: (
			projectId: string,
			options?: ProjectRepository.RefreshProjectOptions,
		) => Effect.Effect<Project, ProjectRepositoryError>;
		readonly subscribeProjectChangesFx?: (
			listenerFn: (projectId: string) => void,
			projectId?: string,
		) => Effect.Effect<void, EditorProjectHostError, Scope.Scope>;
	}
}
/** Optional host actions; operation presence is their availability. */
export class EditorProjectHost extends Context.Service<
	EditorProjectHost,
	EditorProjectHost.Service
>()("EditorProjectHost") {}
