import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Context, type Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
export namespace EditorResourceOptimization {
	export interface OptimizeResourcesProps {
		readonly expectedRevision: number;
		readonly onProgressFn?: (progress: OptimizeResourcesProgress) => void;
		readonly projectId: string;
		readonly resourceUids: ReadonlyArray<IdSchema.Type>;
		readonly type: "sfx";
	}

	export interface OptimizeResourcesProgress {
		readonly completedResourceCount: number;
		readonly phase: "optimizing" | "saving";
		readonly totalResourceCount: number;
	}

	export interface OptimizeResourcesResult {
		readonly optimizedResourceCount: number;
		readonly originalBytes: number;
		readonly optimizedBytes: number;
		readonly processedResourceCount: number;
		readonly project: ProjectPayloadSchema.Type;
	}
}
/** Optional authored SFX silent-edge trimming, separate from canonical project CRUD. */
export interface EditorResourceOptimizationService {
	readonly optimizeResourcesFx: (
		props: EditorResourceOptimization.OptimizeResourcesProps,
	) => Effect.Effect<EditorResourceOptimization.OptimizeResourcesResult, ProjectRepositoryError>;
}
export class EditorResourceOptimization extends Context.Service<
	EditorResourceOptimization,
	EditorResourceOptimizationService
>()("EditorResourceOptimization") {}
