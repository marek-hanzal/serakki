import type { Queue } from "effect";
import type { BackendEventSchema } from "~studio/application-backend/schema/BackendEventSchema";

/** Object identity is the generation boundary for commands sent to a live client. */
export interface BackendClient {
	readonly id: string;
	readonly generation: string;
	readonly events: Queue.Queue<BackendEventSchema.Type>;
	readonly sendFn: (event: BackendEventSchema.Type) => boolean;
}
