import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";
import { GraphWorkerError } from "~studio/graph/error/GraphWorkerError";
import type { StudioGraphSnapshot } from "~studio/graph/type/StudioGraphSnapshot";

export interface StudioGraphWorker {
	readonly publishFx: (
		project: ProjectPayloadSchema.Type,
	) => Effect.Effect<StudioGraphSnapshot, GraphWorkerError>;
}
