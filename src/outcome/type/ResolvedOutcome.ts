import type { AtmosphereOutcomeSchema } from "~/outcome/schema/AtmosphereOutcomeSchema";
import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import type { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { OrderOutcomeSchema } from "~/outcome/schema/OrderOutcomeSchema";
import type { MoveOutcomeSchema } from "~/outcome/schema/MoveOutcomeSchema";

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
	| ResolvedOutcome.Remove
	| ResolvedOutcome.Counter
	| ResolvedOutcome.CounterTransfer
	| ResolvedOutcome.Order;
export namespace ResolvedOutcome {
	export interface CounterTransfer {
		readonly type: "counter-transfer";
		readonly ownerItemId: IdSchema.Type;
		readonly counterUid: IdSchema.Type;
	}
	export interface Order {
		readonly type: "order";
		/** Only authored Self may no-op after retirement; Query candidates remain exact targets. */
		readonly selfItemId?: IdSchema.Type;
		readonly productionUid: OrderOutcomeSchema.Type["productionUid"];
		/** Conditions retain the outer facts and the exact pre-effect Space context. */
		readonly conditionRuntime: RuntimeSchema.Type;
		readonly conditionContextRuntime?: RuntimeSchema.Type;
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
		readonly duration: AtmosphereOutcomeSchema.Type["duration"];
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
				readonly type: "parent";
				readonly originSpace: IdSchema.Type;
		  }
		| {
				readonly type: "space";
				readonly spaceUid: IdSchema.Type;
		  }
		| {
				readonly type: "inventory";
				readonly owner: "self" | "interaction-target";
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
		readonly itemId: IdSchema.Type;
		readonly itemUid: IdSchema.Type;
	}
	export interface Remove {
		readonly type: "remove";
		readonly ownerItemId: IdSchema.Type;
	}
	export interface Playlist {
		readonly type: "playlist";
		readonly playlistUid: IdSchema.Type;
	}
	export interface Move {
		readonly type: "move";
		readonly ownerItemId: IdSchema.Type;
		readonly ownerItemUid: IdSchema.Type;
		readonly target?: MoveOutcomeSchema.Type["target"];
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
		/** The addressed cell anchors ordinary nearest-empty placement. */
		readonly target?: DropTargetSchema.Type;
	}
	export interface Space {
		readonly type: "space";
		readonly space: string;
		readonly spaceUid?: IdSchema.Type;
	}
}
