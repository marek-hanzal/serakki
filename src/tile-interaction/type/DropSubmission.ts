import type { Effect } from "effect";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import type { DragMovementHold } from "~/tile-interaction/type/DragMovementHold";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";

export interface DropSubmission {
	readonly isPendingActorFx: (actorId: string) => Effect.Effect<boolean, never, never>;
	readonly submitFx: (request: {
		readonly actor: PixiTileActor;
		readonly movementHold?: DragMovementHold;
		readonly commandTarget: DropItemCommand["target"];
		readonly onReturnSettledFn: () => void;
		readonly sourceItem: TileActorItem;
	}) => Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
