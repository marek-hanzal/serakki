import type { z } from "zod";
import type { AtmosphereTransitionCommandSchema } from "~/atmosphere/schema/AtmosphereTransitionCommandSchema";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import type { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";

import type { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";

/** Shared projection vocabulary for authored outcome alternatives and rolls. */
export namespace OutcomeProjection {
	export interface Availability {
		readonly available?: IdSchema.Type;
	}

	export interface Order
		extends Availability,
			Pick<z.infer<typeof OrderOutcomeSchema>, "type" | "target" | "productionUid"> {
		readonly lineUid?: IdSchema.Type;
		readonly title?: string;
		readonly targetItemTitle?: string;
	}

	export interface Time extends Availability {
		readonly type: "time";
		readonly timeOfDayMs: GameTimeSchema.Type;
	}
	export interface Replace extends Availability {
		readonly type: "replace";
		readonly title: string;
	}
	export interface SelfDrop extends Availability {
		readonly type: "self-drop";
		readonly placement: z.infer<typeof PlacementSchema>;
		readonly destinationLabel?: string;
	}

	export interface Counter
		extends Availability,
			Pick<z.infer<typeof CounterOutcomeSchema>, "type" | "counterUid" | "delta"> {
		readonly title?: string;
	}
	export interface CounterTransfer extends Availability {
		readonly type: "counter-transfer";
		readonly counterUid: IdSchema.Type;
		readonly title?: string;
	}

	export interface Remove extends Availability {
		readonly type: "remove";
	}
	export interface Move extends Availability {
		readonly type: "move";
		readonly title?: string;
	}

	export interface Item {
		readonly type: "item";
		readonly itemUid: IdSchema.Type;
		readonly destinationLabel?: string;
		readonly targetLabel?: string;
		readonly quantity: Readonly<z.infer<typeof QuantitySchema>>;
	}

	export interface AuthoredItem extends Item, Availability {
		readonly placement: z.infer<typeof PlacementSchema>;
	}

	export interface Space extends Availability {
		readonly type: "space";
		readonly space: z.infer<typeof SpaceDestinationSchema>;
		readonly spaceTitle?: string;
	}

	export interface SpaceReset extends Availability {
		readonly type: "space-reset";
		readonly spaceUid: IdSchema.Type;
		readonly targetSpaceUid?: IdSchema.Type;
		readonly title?: string;
	}

	export interface Atmosphere extends Availability {
		readonly type: "atmosphere";
		readonly atmosphereUid: IdSchema.Type;
		readonly durationMs: z.infer<typeof AtmosphereTransitionCommandSchema>["durationMs"];
		readonly title?: string;
	}
	export interface Playlist extends Availability {
		readonly type: "playlist";
		readonly title?: string;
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

	export type Set<Item> = Availability & {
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
