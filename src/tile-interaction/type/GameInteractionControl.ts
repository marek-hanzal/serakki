import type { Effect } from "effect";

export interface GameInteractionControl {
	readonly cancelFx: Effect.Effect<void, never, never>;
	readonly registerFx: (cancelFn: () => void) => Effect.Effect<() => void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
