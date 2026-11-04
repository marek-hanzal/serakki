import type { Effect } from "effect";
import type { TileActor } from "~/tile-rendering/type/TileActor";

export interface CursorGrabMotion {
	readonly finishFx: (actor: TileActor) => Effect.Effect<void, never, never>;
	readonly startFx: (
		actor: TileActor,
		pointer: {
			readonly x: number;
			readonly y: number;
		},
	) => Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
