import type { Effect, Semaphore } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { MemoryProjectState } from "~studio/project-authoring/type/MemoryProjectState";
import type { ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";

/** The commit capabilities the memory core lends to its operation families: one permit, the live state read, the revision check and the commit. */
export interface MemoryProjectWrite {
	readonly operations: Semaphore.Semaphore;
	readonly readStateFx: (
		projectId: string,
		operation: ProjectRepositoryOperation,
	) => Effect.Effect<MemoryProjectState, ProjectRepositoryError>;
	readonly assertRevisionFx: (
		state: MemoryProjectState,
		revision: number,
		operation: ProjectRepositoryOperation,
	) => Effect.Effect<void, ProjectRepositoryError>;
	readonly commitFx: (
		operation: ProjectRepositoryOperation,
		state: MemoryProjectState,
		config: GameConfig,
		projectResources: ProjectPayloadSchema.Type["resources"],
		resourceDeletes?: ReadonlySet<number>,
		resourceSources?: MemoryProjectState["sources"],
		admitPublicationFn?: () => ProjectRepositoryError | undefined,
	) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError>;
}
