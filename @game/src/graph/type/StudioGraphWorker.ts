import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";
import { GraphWorkerError } from "~/graph/error/GraphWorkerError";
import type { StudioGraphSnapshot } from "~/graph/type/StudioGraphSnapshot";

export interface StudioGraphWorker {
	readonly publishFx: (
		project: ProjectPayloadSchema.Type,
	) => Effect.Effect<StudioGraphSnapshot, GraphWorkerError>;
}
