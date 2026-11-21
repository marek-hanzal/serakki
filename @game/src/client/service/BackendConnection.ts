import { Context, type Effect } from "effect";

/** One Electron renderer session connected to its loopback backend. */
export interface BackendConnection {
	readonly baseUrl: string;
	readonly fetchFn: typeof fetch;
	readonly readyFx: Effect.Effect<void, unknown, never>;
	readonly subscribeSessionReplacedFn: (listenerFn: () => void) => () => void;
}

export const BackendConnection = Context.Service<BackendConnection>("BackendConnection");
