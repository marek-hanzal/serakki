import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";

/** Captured renderer intent shared by drop preview and authoritative commit dispatch. */
export interface DropItemCommand {
	/** Exact transient hold to release atomically with this drop, when submitted by a drag. */
	readonly movementHoldId?: IdSchema.Type;
	readonly sourceItemId: IdSchema.Type;
	readonly sourceRevision: RevisionSchema.Type;
	readonly sourceLocation: BoardLocationSchema.Type;
	readonly target:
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
