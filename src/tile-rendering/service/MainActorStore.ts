import { Context, type Effect } from "effect";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { TileActor } from "~/tile-rendering/type/TileActor";

export interface MainActorStore {
	readonly actors: ReadonlyMap<number, TileActor>;
	readonly exitingActors: ReadonlySet<TileActor>;
	readonly canonicalItems: ReadonlyMap<number, TileActorItem>;
	readonly destroyExitingActorFx: (actor: TileActor) => Effect.Effect<void, never, never>;
	/** Reads one canonical active-scene anchor without scanning the retained projection. */
	readonly readCanonicalOccupantFx: (
		location: TileActorItem["location"],
	) => Effect.Effect<TileActorItem | null, never, never>;
	readonly releaseActorFx: (actorId: number) => Effect.Effect<TileActor | null, never, never>;
	readonly replaceCanonicalItemsFx: (
		items: ReadonlyArray<TileActorItem>,
	) => Effect.Effect<void, never, never>;
	readonly setActorFx: (actor: TileActor) => Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}

export const MainActorStore = Context.Service<MainActorStore>("MainActorStore");
