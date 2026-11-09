import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import type { PlacementSchema } from "~/item-placement/schema/PlacementSchema";

import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import type { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";

/** Shared projection vocabulary for authored outcome alternatives and rolls. */
export namespace OutcomeProjection {
	export interface Order
		extends Pick<OrderOutcomeSchema.Type, "type" | "target" | "productionUid"> {
		readonly lineUid?: IdSchema.Type;
		readonly title?: string;
		readonly targetItemTitle?: string;
		readonly available?: IdSchema.Type;
	}

	export interface Time {
		readonly type: "time";
		readonly time: GameTimeSchema.Type;
		readonly available?: IdSchema.Type;
	}
	export interface Replace {
		readonly type: "replace";
		readonly title: string;
		readonly available?: IdSchema.Type;
	}
	export interface SelfDrop {
		readonly type: "self-drop";
		readonly placement: PlacementSchema.Type;
		readonly destinationLabel?: string;
		readonly available?: string;
	}

	export interface Counter
		extends Pick<CounterOutcomeSchema.Type, "type" | "counterUid" | "delta"> {
		readonly title?: string;
		readonly available?: IdSchema.Type;
	}
	export interface CounterTransfer {
		readonly type: "counter-transfer";
		readonly counterUid: IdSchema.Type;
		readonly title?: string;
		readonly available?: IdSchema.Type;
	}

	export interface Remove {
		readonly type: "remove";
		readonly available?: IdSchema.Type;
	}
	export interface Move {
		readonly type: "move";
		readonly title?: string;
		readonly available?: IdSchema.Type;
	}

	export interface Item {
		readonly type: "item";
		readonly itemUid: IdSchema.Type;
		readonly destinationLabel?: string;
		readonly targetLabel?: string;
		readonly quantity: Readonly<QuantitySchema.Type>;
	}

	export interface AuthoredItem extends Item {
		readonly placement: PlacementSchema.Type;
		readonly available?: IdSchema.Type;
	}

	export interface Space {
		readonly type: "space";
		readonly space: SpaceDestinationSchema.Type;
		readonly spaceTitle?: string;
		readonly available?: IdSchema.Type;
	}

	export interface SpaceReset {
		readonly type: "space-reset";
		readonly spaceUid: string;
		readonly targetSpaceUid?: string;
		readonly title?: string;
		readonly available?: IdSchema.Type;
	}

	export interface Atmosphere {
		readonly type: "atmosphere";
		readonly atmosphereUid: IdSchema.Type;
		readonly duration: GameTimeSchema.Type;
		readonly title?: string;
		readonly available?: IdSchema.Type;
	}
	export interface Playlist {
		readonly type: "playlist";
		readonly title?: string;
		readonly available?: IdSchema.Type;
	}

	export interface Roll<Item> {
		readonly chance: number;
		readonly outcome: readonly (
			| Item
			| Move
			| Space
			| SpaceReset
			| Playlist
			| Atmosphere
			| Time
			| Replace
			| SelfDrop
			| Remove
			| Counter
			| CounterTransfer
			| Order
		)[];
	}

	export type Set<Item> = {
		readonly available?: IdSchema.Type;
		readonly weight?: number;
	} & (
		| {
				readonly type: "sequence";
				readonly outcome: Roll<Item>["outcome"];
		  }
		| {
				readonly type: "roll";
				readonly roll: readonly Roll<Item>[];
		  }
	);
}
