import type { Queue } from "effect";
import type { BackendEventSchema } from "~/application-backend/schema/BackendEventSchema";

/** Object identity is the generation boundary for commands sent to a live client. */
export interface BackendClient {
	readonly id: string;
	readonly generation: string;
	readonly events: Queue.Queue<BackendEventSchema.Type>;
	readonly sendFn: (event: BackendEventSchema.Type) => boolean;
}

export interface BackendClients {
	readonly connectFn: (id: string) => BackendClient;
	readonly disconnectFn: (client: BackendClient) => void;
	readonly readFn: (id: string, generation?: string) => BackendClient | undefined;
	readonly broadcastFn: (event: BackendEventSchema.Type, excludeClient?: BackendClient) => void;
	readonly subscribeDisconnectFn: (listenerFn: (client: BackendClient) => void) => () => void;
	readonly closeFn: () => void;
}
