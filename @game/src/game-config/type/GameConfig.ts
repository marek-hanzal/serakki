import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { CompiledGameConfigSchema } from "~/game-config/schema/CompiledGameConfigSchema";

/** One prepared configuration snapshot. Keys are definition UIDs, never runtime instance IDs. */
export interface GameConfig extends Omit<GameConfigSchema.Type, "items" | "spaces"> {
	readonly itemById: ReadonlyMap<IdSchema.Type, ItemSchema.Type>;
	readonly spaces: CompiledGameConfigSchema.Type["spaces"];
}
