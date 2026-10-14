import { Context, type Effect } from "effect";
import type { BackendEventSchema } from "~/application-backend/schema/BackendEventSchema";

/** One client connection to the selected data backend, independent of Electron. */
export interface BackendConnection {
	readonly baseUrl: string;
	readonly clientId: string;
	readonly fetchFn: typeof fetch;
	readonly readyFx: Effect.Effect<void, unknown, never>;
	readonly subscribeSessionReplacedFn: (listenerFn: () => void) => () => void;
	readonly localEvents?: BackendConnection.LocalEvents;
}

export namespace BackendConnection {
	/** Optional desktop channel; only its correlated commands depend on an SSE generation. */
	export interface LocalEvents {
		readonly fetchFn: typeof fetch;
		readonly readyFx: Effect.Effect<void, unknown, never>;
		readonly subscribeFn: (listenerFn: (event: BackendEventSchema.Type) => void) => () => void;
	}
}

export const BackendConnection = Context.Service<BackendConnection>("BackendConnection");
