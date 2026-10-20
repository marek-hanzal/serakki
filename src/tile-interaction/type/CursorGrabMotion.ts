import type { Effect } from "effect";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";

export interface CursorGrabMotion {
	readonly finishFx: (actor: PixiTileActor) => Effect.Effect<void, never, never>;
	readonly startFx: (
		actor: PixiTileActor,
		pointer: {
			readonly x: number;
			readonly y: number;
		},
	) => Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
