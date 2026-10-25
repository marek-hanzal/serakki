import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import type { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import type { OutcomeRuleSchema } from "~/outcome/schema/OutcomeRuleSchema";
import type { MoveOutcomeSchema } from "~/outcome/schema/MoveOutcomeSchema";
import type { PositionSchema } from "~/item-location/schema/PositionSchema";

/** Shared projection vocabulary for authored outcome alternatives and rolls. */
export namespace OutcomeProjection {
	export interface Move {
		readonly type: "move";
		readonly distance: MoveOutcomeSchema.Type["distance"];
		readonly activeRuleHints: readonly string[];
		readonly rules?: readonly OutcomeRuleSchema.Type[];
	}
	export interface Item {
		readonly type: "item";
		readonly itemUid: IdSchema.Type;
		readonly space?: number;
		readonly position?: Readonly<PositionSchema.Type>;
		readonly title: string;
		readonly quantity: Readonly<QuantitySchema.Type>;
		readonly activeRuleHints: readonly string[];
	}

	export interface AuthoredItem extends Item {
		readonly placement: PlacementSchema.Type;
		readonly rules: readonly OutcomeRuleSchema.Type[];
	}

	export interface Space {
		readonly type: "space";
		readonly space: SpaceDestinationSchema.Type;
		readonly templateTitle?: string;
		readonly activeRuleHints: readonly string[];
		readonly rules?: readonly OutcomeRuleSchema.Type[];
	}

	export interface Template {
		readonly type: "template";
		readonly templateUid: string;
		readonly space?: number;
		readonly title?: string;
		readonly activeRuleHints: readonly string[];
		readonly rules?: readonly OutcomeRuleSchema.Type[];
	}

	export interface Playlist {
		readonly type: "playlist";
		readonly playlistUid?: IdSchema.Type;
		readonly title?: string;
		readonly activeRuleHints: readonly string[];
		readonly rules?: readonly OutcomeRuleSchema.Type[];
	}

	export type Roll<Item> =
		| {
				readonly kind: "guaranteed";
				readonly outcome: readonly (Item | Move | Space | Template | Playlist)[];
		  }
		| {
				readonly kind: "chance";
				readonly chance: number;
				readonly outcome: readonly (Item | Move | Space | Template | Playlist)[];
		  };

	export interface Set<Item> {
		readonly activeRuleHints: readonly string[];
		readonly rules?: readonly OutcomeRuleSchema.Type[];
		readonly weight: number;
		readonly roll: readonly Roll<Item>[];
	}
}
