import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";
import { GraphWorkerError } from "~/graph/error/GraphWorkerError";
import type { EditorGraphSnapshot } from "~/graph/type/EditorGraphSnapshot";

export interface EditorGraphWorker {
	readonly publishFx: (
		project: ProjectPayloadSchema.Type,
	) => Effect.Effect<EditorGraphSnapshot, GraphWorkerError>;
}
