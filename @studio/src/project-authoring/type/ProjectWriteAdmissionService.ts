import { type Effect } from "effect";
import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";

export interface ProjectWriteAdmissionService {
	readonly isNavigationBlockedFn: () => boolean;
	readonly acquireIdentityRenameFx: (
		isNavigationPendingFn: () => boolean,
	) => Effect.Effect<Effect.Effect<void, never, never>, ProjectRepositoryError, never>;
	readonly acquireReplacementFx: (
		isNavigationPendingFn: () => boolean,
	) => Effect.Effect<Effect.Effect<void, never, never>, ProjectRepositoryError, never>;
	readonly admitWriteFx: <Value, Error, Requirements>(
		operation: ProjectRepositoryOperation,
		effect: Effect.Effect<Value, Error, Requirements>,
	) => Effect.Effect<Value, Error | ProjectRepositoryError, Requirements>;
}
