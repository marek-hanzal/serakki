import type { Effect } from "effect";

export namespace GameInteractionControl {
	export interface Scene {
		readonly cancelFn: () => void;
		/** Joins acquisition rollback or the complete scene teardown. */
		readonly closeFx: Effect.Effect<void, never, never>;
	}
}

export interface GameInteractionControl {
	readonly cancelFx: Effect.Effect<void, never, never>;
	/** Null rejects a scene before acquisition after its parent capabilities have retired. */
	readonly registerFx: (
		scene: GameInteractionControl.Scene,
	) => Effect.Effect<(() => void) | null, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
