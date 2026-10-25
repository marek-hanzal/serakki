import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import type { PlacementSchema } from "~/item-placement/schema/PlacementSchema";
import type { MoveOutcomeSchema } from "~/outcome/schema/MoveOutcomeSchema";
import type { PositionSchema } from "~/item-location/schema/PositionSchema";

/** Selected results after chance, availability and quantities resolve; Inventory destinations bind on application. */
export type ResolvedOutcome =
	| ResolvedOutcome.Item
	| ResolvedOutcome.Move
	| ResolvedOutcome.Inventory
	| ResolvedOutcome.Space
	| ResolvedOutcome.Template
	| ResolvedOutcome.Playlist;
export namespace ResolvedOutcome {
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
		readonly templateUid: IdSchema.Type;
	}
	export interface Template {
		readonly type: "template";
		readonly space: number;
		readonly templateUid: IdSchema.Type;
	}
	export interface Item {
		readonly type: "item";
		readonly itemUid: IdSchema.Type;
		readonly quantity: PositiveIntegerSchema.Type;
		readonly placement: PlacementSchema.Type;
		readonly space?: number;
		readonly position?: PositionSchema.Type;
	}
	export interface Space {
		readonly type: "space";
		readonly space: number;
	}
}
