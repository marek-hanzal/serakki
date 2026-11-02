import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import type { BoardItemReference } from "~/item-interaction/type/BoardItemReference";

/** Player identity intent and strict tool CAS remain distinct through preview and atomic application. */
export type DropItemCommand =
	| {
			readonly kind: "semantic";
			readonly movementHoldId?: IdSchema.Type;
			readonly source: BoardItemReference;
			readonly target: DropItemCommand.SemanticTarget;
	  }
	| {
			readonly kind: "exact";
			readonly movementHoldId?: IdSchema.Type;
			readonly source: {
				readonly itemId: IdSchema.Type;
				readonly revision: RevisionSchema.Type;
				readonly location: BoardLocationSchema.Type;
			};
			readonly target: DropItemCommand.ExactTarget;
	  };

export namespace DropItemCommand {
	export type SemanticTarget =
		| {
				readonly kind: "slot";
				readonly location: BoardLocationSchema.Type;
				readonly occupant: {
					readonly itemId: IdSchema.Type;
					readonly itemUid: IdSchema.Type;
				} | null;
		  }
		| {
				readonly kind: "unsupported";
		  };
	export type ExactTarget =
		| {
				readonly kind: "slot";
				readonly location: BoardLocationSchema.Type;
				readonly occupant: {
					readonly itemId: IdSchema.Type;
					readonly revision: RevisionSchema.Type;
				} | null;
		  }
		| {
				readonly kind: "unsupported";
		  };
}
