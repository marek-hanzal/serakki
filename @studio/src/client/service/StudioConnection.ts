import { Context, type Effect } from "effect";
import type { BackendConnection } from "~/client/service/BackendConnection";
import type { StudioEventSchema } from "~studio/client/schema/StudioEventSchema";

/** Studio's renderer connection adds its event channel to Game's. */
export interface StudioConnection extends BackendConnection {
	readonly localEvents: StudioConnection.LocalEvents;
}

export namespace StudioConnection {
	/** Studio event channel; only its correlated commands depend on an SSE generation. */
	export interface LocalEvents {
		readonly fetchFn: typeof fetch;
		readonly readyFx: Effect.Effect<void, unknown, never>;
		readonly subscribeFn: (listenerFn: (event: StudioEventSchema.Type) => void) => () => void;
	}
}

export const StudioConnection = Context.Service<StudioConnection>("StudioConnection");
