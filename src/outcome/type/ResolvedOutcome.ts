import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import type { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import type { MoveOutcomeSchema } from "~/outcome/schema/MoveOutcomeSchema";
import type { PositionSchema } from "~/item-location/schema/PositionSchema";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";

/** Selected results after chance, availability and quantities resolve; Inventory destinations bind on application. */
export type ResolvedOutcome =
	| ResolvedOutcome.Item
	| ResolvedOutcome.SelfDrop
	| ResolvedOutcome.Replace
	| ResolvedOutcome.Move
	| ResolvedOutcome.Inventory
	| ResolvedOutcome.Space
	| ResolvedOutcome.SpaceReset
	| ResolvedOutcome.Atmosphere
	| ResolvedOutcome.Playlist
	| ResolvedOutcome.Time
	| ResolvedOutcome.Stack
	| ResolvedOutcome.Restore
	| ResolvedOutcome.Remove
	| ResolvedOutcome.Counter
	| ResolvedOutcome.Order;
export namespace ResolvedOutcome {
	export interface DropTarget {
		readonly itemId: IdSchema.Type;
		readonly itemUid: IdSchema.Type;
		readonly location: BoardLocationSchema.Type;
	}
	export interface Order {
		readonly type: "order";
		/** Only authored Self may no-op after retirement; Query candidates remain exact targets. */
		readonly selfItemId?: IdSchema.Type;
		readonly productionUid: OrderOutcomeSchema.Type["productionUid"];
		/** Query population and namespaces are pinned; application rechecks live admission. */
		readonly candidates: readonly {
			readonly itemId: IdSchema.Type;
			readonly itemUid: IdSchema.Type;
			readonly subject: RuntimeItemSchema.Type;
			readonly origin: BoardLocationSchema.Type;
		}[];
	}
	export interface Atmosphere {
		readonly type: "atmosphere";
		readonly space: IdSchema.Type;
		readonly atmosphereUid: IdSchema.Type;
	}
	export interface Time {
		readonly type: "time";
		readonly time: GameTimeSchema.Type;
	}
	export interface Replace {
		readonly type: "replace";
		readonly ownerItemId: IdSchema.Type;
		readonly itemUid: IdSchema.Type;
	}
	export type DropDestination =
		| {
				readonly type: "space";
				readonly spaceUid: IdSchema.Type;
		  }
		| {
				readonly type: "inventory";
				readonly owner: "self" | "merge-target";
				readonly spaceUid: IdSchema.Type;
				readonly ownerItemId: IdSchema.Type;
		  }
		| {
				readonly type: "previous";
				readonly space?: string;
		  };
	export interface SelfDrop {
		readonly type: "self-drop";
		readonly ownerItemId: IdSchema.Type;
		readonly placement: PlacementSchema.Type;
		readonly destination?: DropDestination;
	}

	export interface Counter {
		readonly type: "counter";
		readonly counterUid: IdSchema.Type;
		readonly delta: number;
		readonly targets: readonly {
			readonly itemId: IdSchema.Type;
			readonly itemUid: IdSchema.Type;
		}[];
	}
	export interface Remove {
		readonly type: "remove";
		readonly ownerItemId: IdSchema.Type;
	}
	export interface Stack {
		readonly type: "stack";
		readonly lineUid?: IdSchema.Type;
		readonly mergeActionId?: string;
		readonly ownerItemId: IdSchema.Type;
		readonly itemUid: IdSchema.Type;
	}
	export interface Restore {
		readonly type: "restore";
		readonly ownerItemId: IdSchema.Type;
	}
	export interface Playlist {
		readonly type: "playlist";
		readonly playlistUid?: IdSchema.Type;
	}
	export interface Move {
		readonly type: "move";
		readonly ownerItemId: IdSchema.Type;
		readonly distance: MoveOutcomeSchema.Type["distance"];
	}
	export interface Inventory {
		readonly type: "inventory";
		readonly ownerItemId: IdSchema.Type;
		readonly spaceUid: IdSchema.Type;
	}
	export interface SpaceReset {
		readonly type: "space-reset";
		readonly space: string;
		readonly spaceUid: IdSchema.Type;
	}
	export interface Item {
		readonly type: "item";
		readonly itemUid: IdSchema.Type;
		readonly quantity: PositiveIntegerSchema.Type;
		readonly placement: PlacementSchema.Type;
		readonly destination?: DropDestination;
		readonly position?: PositionSchema.Type;
		/** Existing targets stay pinned; an absent remote Space binds once after ordinary first-use initialization. */
		readonly target?:
			| DropTarget
			| Extract<
					DropTargetSchema.Type,
					{
						type: "space";
					}
			  >
			| null;
	}
	export interface Space {
		readonly type: "space";
		readonly space: string;
		readonly spaceUid?: IdSchema.Type;
	}
}
