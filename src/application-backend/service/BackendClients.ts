import type { Effect, Queue } from "effect";
import type { BackendEventSchema } from "~/application-backend/schema/BackendEventSchema";

/** Object identity is the generation boundary for commands sent to a live client. */
export interface BackendClient {
	readonly id: string;
	readonly generation: string;
	readonly events: Queue.Queue<BackendEventSchema.Type>;
	readonly sendFn: (event: BackendEventSchema.Type) => boolean;
}

/** Activation waits for admitted operations; reconnect never changes the active app identity. */
export interface BackendClients {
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
	readonly withActiveFx: <A, E, R>(
		client: BackendClient,
		operation: Effect.Effect<A, E, R>,
	) => Effect.Effect<BackendClients.Admission<A>, E, R>;
	readonly withActiveIdFx: <A, E, R>(
		id: string,
		operation: Effect.Effect<A, E, R>,
	) => Effect.Effect<BackendClients.Admission<A>, E, R>;
	readonly connectFn: (id: string) => BackendClient;
	readonly disconnectFn: (client: BackendClient) => void;
	readonly readFn: (id: string, generation?: string) => BackendClient | undefined;
	readonly broadcastFn: (event: BackendEventSchema.Type, excludeClient?: BackendClient) => void;
	readonly subscribeDisconnectFn: (listenerFn: (client: BackendClient) => void) => () => void;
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
		  }
		| {
				readonly type: "reconnected";
		  };
}
