import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";

/** One exact live grid identity projected for the shared Canvas tile actor layer. */
export interface TileActorItem extends TileActorVisual {
	readonly id: number;
	readonly itemUid: number;
	readonly location: BoardLocationSchema.Type;
	readonly jobProgress?: GameViewSchema.Actor["jobProgress"];
	/** Waiting-cursor presentation; instant jobs never flash a wait. */
	readonly running: boolean;
	readonly shortcutAvailable: boolean;
}
