import { type Effect } from "effect";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { ProjectRepositoryOperation } from "~/project-authoring/type/ProjectRepositoryOperation";
import type { ProjectReplacementOperation } from "~/project-authoring/type/ProjectReplacementOperation";

export interface ProjectWriteAdmissionService {
	readonly isNavigationBlockedFn: () => boolean;
	readonly acquireIdentityRenameFx: (
		isNavigationPendingFn: () => boolean,
	) => Effect.Effect<Effect.Effect<void, never, never>, ProjectRepositoryError, never>;
	readonly acquireReplacementFx: (
		operation: ProjectReplacementOperation,
		isNavigationPendingFn: () => boolean,
	) => Effect.Effect<Effect.Effect<void, never, never>, ProjectRepositoryError, never>;
	readonly admitWriteFx: <Value, Error, Requirements>(
		operation: ProjectRepositoryOperation,
		effect: Effect.Effect<Value, Error, Requirements>,
	) => Effect.Effect<Value, Error | ProjectRepositoryError, Requirements>;
}
