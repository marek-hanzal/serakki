import type { Effect } from "effect";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

export namespace DropPresentation {
	export interface Swap {
		readonly actor: TileActor;
		readonly origin: BoardLocationSchema.Type;
		readonly destination: BoardLocationSchema.Type;
	}
}

export interface DropPresentation {
	readonly isSettledFx: Effect.Effect<boolean, never, never>;
	readonly beginFx: (
		sourceActorId: string,
		swap?: DropPresentation.Swap,
	) => Effect.Effect<number, never, never>;
	readonly settleFx: (
		generation: number,
	) => Effect.Effect<DropPresentation.Swap | undefined, never, never>;
	readonly isPendingActorFx: (actorId: string) => Effect.Effect<boolean, never, never>;
	readonly readSwapFx: (
		actor: TileActor,
	) => Effect.Effect<DropPresentation.Swap | undefined, never, never>;
	readonly cancelSwapFx: (actor: TileActor) => Effect.Effect<boolean, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
