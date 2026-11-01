import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";
import type { DropDestinationSchema } from "~/outcome/schema/DropDestinationSchema";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import type { PlacementSchema } from "~/item-placement/schema/PlacementSchema";

import type { MoveOutcomeSchema } from "~/outcome/schema/MoveOutcomeSchema";
import type { PositionSchema } from "~/item-location/schema/PositionSchema";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import type { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";

/** Shared projection vocabulary for authored outcome alternatives and rolls. */
export namespace OutcomeProjection {
	export interface Order
		extends Pick<OrderOutcomeSchema.Type, "type" | "target" | "productionUid"> {
		readonly productionOwnerItemUid?: IdSchema.Type;
		readonly lineUid?: IdSchema.Type;
		readonly title?: string;
		readonly targetItemTitle?: string;
		readonly activeRuleHints: readonly string[];
		readonly enable?: IdSchema.Type;
		readonly disable?: IdSchema.Type;
	}

	export interface Time {
		readonly type: "time";
		readonly time: GameTimeSchema.Type;
		readonly activeRuleHints: readonly string[];
		readonly enable?: IdSchema.Type;
		readonly disable?: IdSchema.Type;
	}
	export interface Replace extends Omit<Stack, "type"> {
		readonly type: "replace";
	}
	export interface SelfDrop {
		readonly type: "self-drop";
		readonly placement: PlacementSchema.Type;
		readonly destination?: DropDestinationSchema.Type;
		readonly destinationLabel?: string;
		readonly activeRuleHints: readonly string[];
		readonly enable?: string;
		readonly disable?: string;
	}

	export interface Counter
		extends Pick<
			CounterOutcomeSchema.Type,
			"type" | "counterUid" | "target" | "operation" | "amount"
		> {
		readonly counterOwnerItemUid?: IdSchema.Type;
		readonly title?: string;
		readonly targetItemTitle?: string;
		readonly activeRuleHints: readonly string[];
		readonly enable?: IdSchema.Type;
		readonly disable?: IdSchema.Type;
	}
	export interface Stack {
		readonly type: "stack";
		readonly itemUid: IdSchema.Type;
		readonly title: string;
		readonly activeRuleHints: readonly string[];
		readonly enable?: IdSchema.Type;
		readonly disable?: IdSchema.Type;
	}
	export interface Restore {
		readonly type: "restore";
		readonly activeRuleHints: readonly string[];
		readonly enable?: IdSchema.Type;
		readonly disable?: IdSchema.Type;
	}
	export interface Remove {
		readonly type: "remove";
		readonly activeRuleHints: readonly string[];
		readonly enable?: IdSchema.Type;
		readonly disable?: IdSchema.Type;
	}
	export interface Move {
		readonly type: "move";
		readonly distance: MoveOutcomeSchema.Type["distance"];
		readonly activeRuleHints: readonly string[];
		readonly enable?: IdSchema.Type;
		readonly disable?: IdSchema.Type;
	}
	export interface Item {
		readonly type: "item";
		readonly itemUid: IdSchema.Type;
		readonly destination?: DropDestinationSchema.Type;
		readonly destinationLabel?: string;
		readonly spaceUid?: string;
		readonly spaceTitle?: string;
		readonly position?: Readonly<PositionSchema.Type>;
		readonly target?: DropTargetSchema.Type;
		readonly targetLabel?: string;
		readonly title: string;
		readonly quantity: Readonly<QuantitySchema.Type>;
		readonly activeRuleHints: readonly string[];
	}

	export interface AuthoredItem extends Item {
		readonly placement: PlacementSchema.Type;
		readonly enable: IdSchema.Type;
		readonly disable: IdSchema.Type;
	}

	export interface Space {
		readonly type: "space";
		readonly space: SpaceDestinationSchema.Type;
		readonly spaceTitle?: string;
		readonly activeRuleHints: readonly string[];
		readonly enable?: IdSchema.Type;
		readonly disable?: IdSchema.Type;
	}

	export interface SpaceReset {
		readonly type: "space-reset";
		readonly spaceUid: string;
		readonly targetSpaceUid?: string;
		readonly title?: string;
		readonly activeRuleHints: readonly string[];
		readonly enable?: IdSchema.Type;
		readonly disable?: IdSchema.Type;
	}

	export interface Atmosphere {
		readonly type: "atmosphere";
		readonly atmosphereUid: IdSchema.Type;
		readonly title?: string;
		readonly activeRuleHints: readonly string[];
		readonly enable?: IdSchema.Type;
		readonly disable?: IdSchema.Type;
	}
	export interface Playlist {
		readonly type: "playlist";
		readonly playlistUid?: IdSchema.Type;
		readonly title?: string;
		readonly activeRuleHints: readonly string[];
		readonly enable?: IdSchema.Type;
		readonly disable?: IdSchema.Type;
	}

	export type Roll<Item> =
		| {
				readonly kind: "guaranteed";
				readonly outcome: readonly (
					| Item
					| Move
					| Space
					| SpaceReset
					| Playlist
					| Atmosphere
					| Time
					| Stack
					| Restore
					| Replace
					| SelfDrop
					| Remove
					| Counter
					| Order
				)[];
		  }
		| {
				readonly kind: "chance";
				readonly chance: number;
				readonly outcome: readonly (
					| Item
					| Move
					| Space
					| SpaceReset
					| Playlist
					| Atmosphere
					| Time
					| Stack
					| Restore
					| Replace
					| SelfDrop
					| Remove
					| Counter
					| Order
				)[];
		  };

	export interface Set<Item> {
		readonly activeRuleHints: readonly string[];
		readonly enable?: IdSchema.Type;
		readonly disable?: IdSchema.Type;
		readonly weight: number;
		readonly roll: readonly Roll<Item>[];
	}
}
