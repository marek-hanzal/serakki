import type { Effect } from "effect";

import type { TileActor } from "~/tile-rendering/type/TileActor";

/** Owns the non-interactive visual anchor left behind by one active main-scene drag. */
export interface DragOriginGhosts {
	readonly beginFx: (actor: TileActor) => Effect.Effect<void, never, never>;
	readonly settleFx: (actor: TileActor) => Effect.Effect<void, never, never>;
	readonly clearFx: Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
