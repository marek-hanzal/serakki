import type { Queue } from "effect";
import type { BackendEventSchema } from "~/client/schema/BackendEventSchema";

/** Object identity is the generation boundary for commands sent to a live client; `Event` adds the application's own events. */
export interface BackendClient<Event = never> {
	readonly id: string;
	readonly generation: string;
	readonly events: Queue.Queue<BackendEventSchema.Type | Event>;
	readonly sendFn: (event: BackendEventSchema.Type | Event) => boolean;
}
