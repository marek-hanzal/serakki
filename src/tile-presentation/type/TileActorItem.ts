import type { readRuntimeItemPrimaryActionFx } from "~/item-interaction/fx/readRuntimeItemPrimaryActionFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** One exact live grid identity projected for the shared Canvas tile actor layer. */
export interface TileActorItem extends TileActorVisual {
	readonly ui: ItemSchema.Type["ui"];
	readonly badgeCount?: number;
	readonly colorFraction?: number;
	readonly id: string;
	readonly revision: string;
	readonly location: BoardLocationSchema.Type;
	readonly progressRatio?: number;
	/** Waiting-cursor presentation; instant jobs never flash a wait. */
	readonly running: boolean;
	readonly primaryAction: readRuntimeItemPrimaryActionFx.Result;
}
