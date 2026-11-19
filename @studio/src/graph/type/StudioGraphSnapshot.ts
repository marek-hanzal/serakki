import { Effect } from "effect";
import { GraphWorkerError } from "~studio/graph/error/GraphWorkerError";
import type { GraphResult } from "~studio/graph/type/GraphResult";
import type { GraphQuerySchema } from "~studio/graph/schema/GraphQuerySchema";

export interface StudioGraphSnapshot {
	readonly queryFx: (
		query: GraphQuerySchema.Type,
	) => Effect.Effect<GraphResult, GraphWorkerError>;
}
