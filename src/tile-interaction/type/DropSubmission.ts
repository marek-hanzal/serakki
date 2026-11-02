import type { Effect } from "effect";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";

export interface DropSubmission {
	readonly isPendingActorFx: (actorId: string) => Effect.Effect<boolean, never, never>;
	readonly submitFx: (request: {
		readonly actor: PixiTileActor;
		readonly interactionId: number;
		readonly commandTarget: GameWorkerProtocolSchema.InteractionDestination;
		readonly onReturnSettledFn: () => void;
		readonly sourceItem: TileActorItem;
	}) => Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
