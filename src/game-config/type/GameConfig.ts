import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** One prepared configuration snapshot. Keys are definition UIDs, never runtime instance IDs. */
export interface GameConfig extends Omit<GameConfigSchema.Type, "items"> {
	readonly itemById: ReadonlyMap<IdSchema.Type, ItemSchema.Type>;
}
