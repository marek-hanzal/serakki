import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";

/** Immutable numeric gameplay input; authored text and renderer resources stay in the host catalog. */
export interface CoreGameConfig {
	readonly counters: readonly {
		readonly uid: number;
	}[];
	readonly groups: readonly {
		readonly uid: number;
	}[];
	readonly start: GameConfig["start"];
	readonly items: Readonly<Record<number, CoreGameConfig.Item>>;
	readonly spaces: readonly Pick<
		GameConfig["spaces"][number],
		"uid" | "width" | "height" | "mask" | "board" | "atmosphereUid"
	>[];
	readonly atmospheres: readonly {
		readonly uid: number;
		readonly lighting: {
			readonly phases: readonly {
				readonly uid: number;
				readonly timeOfDayMs: number;
			}[];
		};
	}[];
	readonly music?: {
		readonly defaultPlaylistUid?: number;
		readonly playlists: Readonly<Record<number, Readonly<Record<string, never>>>>;
	};
}

export namespace CoreGameConfig {
	export type Rule = {
		[Variant in RuleSchema.Type as Variant["type"]]: Omit<Variant, "hint"> & {
			readonly hasHint: boolean;
		};
	}[RuleSchema.Type["type"]];
	export interface Group extends Omit<ConditionSchema.Group, "title" | "children"> {
		readonly children: Node[];
	}
	export type Node = Rule | Group;
	export interface Item {
		readonly uid: number;
		readonly ui: ItemSchema.Type["ui"];
		readonly trigger: ItemSchema.Type["trigger"];
		readonly artwork: Pick<ItemSchema.Type["artwork"], "materialUid" | "alternatives">;
		readonly groups?: readonly number[];
		readonly counters?: readonly InitialCounterSchema.Type[];
		readonly conditions: readonly {
			readonly uid: number;
			readonly root: Node;
		}[];
		readonly production?: {
			readonly lines: readonly Omit<
				ProductionLineSchema.Type,
				"title" | "description" | "artwork" | "ui"
			>[];
		};
		readonly interval?: readonly IntervalSchema.Type[];
		readonly interactions?: readonly InteractionSchema.Type[];
	}
}
