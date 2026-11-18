import { Effect } from "effect";
import { GraphWorkerError } from "~/graph/error/GraphWorkerError";
import type { GraphResult } from "~/graph/type/GraphResult";
import type { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";

export interface StudioGraphSnapshot {
	readonly queryFx: (
		query: GraphQuerySchema.Type,
	) => Effect.Effect<GraphResult, GraphWorkerError>;
}
