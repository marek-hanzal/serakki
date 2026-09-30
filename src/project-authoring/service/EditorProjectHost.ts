import { Context, type Effect, type Scope } from "effect";

import type { EditorSourceExportSchema } from "~/project-authoring/schema/EditorSourceExportSchema";
import type { EditorProjectHostError } from "~/project-authoring/error/EditorProjectHostError";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { ProjectDescriptor } from "~/project-authoring/schema/ProjectDescriptorSchema";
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
		readonly readServiceStatusFx: Effect.Effect<ServiceStatus, EditorProjectHostError>;
		readonly refreshProjectFx: (
			projectId: string,
		) => Effect.Effect<Project, ProjectRepositoryError>;
		readonly importJsonDirectoryFx: Effect.Effect<
			ProjectDescriptor | null,
			ProjectRepositoryError
		>;
		readonly importInstalledSerapackFx: (
			packageId: string,
		) => Effect.Effect<ProjectDescriptor, ProjectRepositoryError>;
		readonly exportJsonDirectoryFx: (
			projectId: string,
		) => Effect.Effect<EditorSourceExportSchema.Type | null, ProjectRepositoryError>;
		readonly dismissInvalidProjectFx: (
			root: string,
		) => Effect.Effect<void, ProjectRepositoryError>;
		readonly openProjectDirectoryFx: (
			root: string,
		) => Effect.Effect<void, ProjectRepositoryError>;
		/** Observes external canonical writes until the consumer's scope closes. */
		readonly subscribeProjectChangesFx: (
			listenerFn: (projectId: string) => void,
		) => Effect.Effect<void, EditorProjectHostError, Scope.Scope>;
	}
}

/** Host source selection, refresh and external invalidation; CRUD stays in ProjectRepository. */
export class EditorProjectHost extends Context.Service<
	EditorProjectHost,
	EditorProjectHost.Service
>()("EditorProjectHost") {}
