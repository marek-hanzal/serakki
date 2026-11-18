import type { Effect } from "effect";

/** Exact Game's renderer readers retire before its session or media can be released. */
export interface GamePresentation {
	readonly isRetiredFn: () => boolean;
	readonly isRetirementCompleteFn: () => boolean;
	readonly subscribeFn: (listenerFn: () => void) => () => void;
	readonly registerFx: (closeFx: Effect.Effect<void>) => Effect.Effect<(() => void) | null>;
	readonly retireFx: Effect.Effect<void>;
}
