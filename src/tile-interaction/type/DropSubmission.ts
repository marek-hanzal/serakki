import type { Effect } from "effect";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";

export interface DropSubmission {
	readonly isPendingActorFx: (actorId: string) => Effect.Effect<boolean, never, never>;
	readonly isSwapPendingFx: (actor: TileActor) => Effect.Effect<boolean, never, never>;
	readonly submitFx: (request: {
		readonly actor: TileActor;
		readonly interactionId: number;
		readonly commandTarget: GameWorkerProtocolSchema.InteractionDestination;
		readonly onReturnSettledFn: () => void;
		readonly sourceItem: TileActorItem;
		readonly swapTarget?: TileActor;
	}) => Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
