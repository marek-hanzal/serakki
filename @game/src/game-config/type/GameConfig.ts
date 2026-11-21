import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SpaceTopology } from "~/space/type/SpaceTopology";

/** One prepared configuration snapshot. Keys are definition UIDs, never runtime instance IDs. */
export interface GameConfig extends Omit<GameConfigSchema.Type, "items" | "spaces"> {
	readonly itemById: ReadonlyMap<IdSchema.Type, ItemSchema.Type>;
	readonly spaces: GameConfig.Space[];
}

export namespace GameConfig {
	/** Preparation derives topology from authored geometry; no serialized format carries it. */
	export type Space = GameConfigSchema.Type["spaces"][number] & {
		readonly topology: SpaceTopology;
	};
}
