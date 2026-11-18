import type { Effect } from "effect";

/** A host selects one process owner before session acquisition; transport loss never changes engines. */
export interface GameWorkerTransport {
	readonly postMessageFn: (message: unknown, transfer?: Transferable[]) => void;
	readonly subscribeFn: (
		onMessageFn: (message: unknown) => void,
		onErrorFn: (cause: unknown) => void,
	) => () => void;
	readonly terminateFn: () => void;
}

export namespace GameWorkerTransport {
	export type FactoryFx = (sessionId: string) => Effect.Effect<GameWorkerTransport, unknown>;
}
