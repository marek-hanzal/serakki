import { Context, type Effect } from "effect";
import type { BackendEventSchema } from "~studio/application-backend/schema/BackendEventSchema";

/** One Electron renderer session connected to its loopback backend. */
export interface BackendConnection {
	readonly baseUrl: string;
	readonly fetchFn: typeof fetch;
	readonly readyFx: Effect.Effect<void, unknown, never>;
	readonly subscribeSessionReplacedFn: (listenerFn: () => void) => () => void;
	readonly localEvents: BackendConnection.LocalEvents;
}

export namespace BackendConnection {
	/** Studio event channel; only its correlated commands depend on an SSE generation. */
	export interface LocalEvents {
		readonly fetchFn: typeof fetch;
		readonly readyFx: Effect.Effect<void, unknown, never>;
		readonly subscribeFn: (listenerFn: (event: BackendEventSchema.Type) => void) => () => void;
	}
}

export const BackendConnection = Context.Service<BackendConnection>("studio/BackendConnection");
