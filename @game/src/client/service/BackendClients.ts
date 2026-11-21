import type { Effect } from "effect";
import type { BackendEventSchema } from "~/client/schema/BackendEventSchema";
import type { BackendClient } from "~/client/type/BackendClient";

/** Activation waits for admitted operations; reconnect never changes the active app identity. `Event` adds the application's own events. */
export interface BackendClients<Event = never> {
	readonly isActiveFn: (id: string) => boolean;
	readonly openFx: <E, R>(
		id: string,
		releasePreviousFx: (id: string) => Effect.Effect<void, E, R>,
		signal?: AbortSignal,
	) => Effect.Effect<boolean, E, R>;
	readonly closeActiveFx: <E, R>(
		id: string,
		generation: string | undefined,
		releaseFx: (id: string) => Effect.Effect<void, E, R>,
	) => Effect.Effect<void, E, R>;
	/** Native death cancels queued openings and revokes admission; cleanup waits for accepted operations. */
	readonly retireFx: <E, R>(
		id: string,
		releaseFx: (id: string) => Effect.Effect<void, E, R>,
	) => Effect.Effect<void, E, R>;
	readonly withActiveIdFx: <A, E, R>(
		id: string,
		operation: Effect.Effect<A, E, R>,
	) => Effect.Effect<BackendClients.Admission<A>, E, R>;
	readonly connectFn: (id: string) => BackendClient<Event>;
	readonly disconnectFn: (client: BackendClient<Event>) => void;
	readonly readFn: (id: string, generation?: string) => BackendClient<Event> | undefined;
	/** Sends to every connected client except `excludeClient`. */
	readonly broadcastFn: (
		event: BackendEventSchema.Type | Event,
		excludeClient?: BackendClient<Event>,
	) => void;
	/** Reports each connection once, when it leaves the registry: at replacement, reconnect displacement, disconnect or close. */
	readonly subscribeDisconnectFn: (
		listenerFn: (client: BackendClient<Event>) => void,
	) => () => void;
	readonly closeFn: () => void;
}

export namespace BackendClients {
	export type Admission<A> =
		| {
				readonly type: "accepted";
				readonly value: A;
		  }
		| {
				readonly type: "replaced";
		  };
}
