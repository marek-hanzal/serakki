import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { PlacementPlan } from "~/item-placement/type/PlacementPlan";
import type { SpaceExecutionIdentity } from "~/space/type/SpaceExecutionIdentity";

export namespace EngineFact {
	/** Ordered outcome effects and their nested transition facts form one recursive contract. */
	export type AppliedOutcome =
		| EngineFact.AppliedOutcome.Item
		| EngineFact.AppliedOutcome.Replace
		| EngineFact.AppliedOutcome.Move
		| EngineFact.AppliedOutcome.Stack
		| EngineFact.AppliedOutcome.Restore
		| EngineFact.AppliedOutcome.Remove
		| EngineFact.AppliedOutcome.Order
		| EngineFact.AppliedOutcome.Counter
		| EngineFact.AppliedOutcome.SpaceReset;
	export namespace AppliedOutcome {
		export interface Order {
			readonly type: "order";
			readonly facts: readonly EngineFact[];
		}
		export interface Replace {
			readonly type: "replace";
			readonly facts: readonly EngineFact[];
		}
		export interface Counter {
			readonly type: "counter";
			readonly facts: readonly EngineFact[];
		}
		export interface Remove {
			readonly type: "remove";
			readonly facts: readonly EngineFact[];
		}
		export interface Restore extends Omit<Stack, "type"> {
			readonly type: "restore";
		}
		export interface Stack {
			readonly type: "stack";
			readonly facts: readonly EngineFact[];
			readonly activatedItemId?: IdSchema.Type;
		}

		export interface Move {
			readonly type: "move";
			readonly facts: readonly EngineFact[];
		}
		export interface Item {
			readonly type: "item";
			readonly placement: PlacementPlan;
			readonly facts?: readonly EngineFact[];
		}
		export interface SpaceReset {
			readonly type: "space-reset";
			readonly space: string;
			readonly spaceUid: IdSchema.Type;
			readonly removed: readonly RuntimeItemSchema.Type[];
		}
	}
}

/** Internal transition facts; only the final Runtime draft can turn them into public events. */
export type EngineFact =
	| GameEventSchema.Type
	| {
			readonly type: "outcome:applied";
			readonly originItemId?: IdSchema.Type;
			readonly originSpace?: SpaceExecutionIdentity;
			readonly effects: readonly EngineFact.AppliedOutcome[];
	  }
	| {
			readonly type: "space:rebuilt";
			readonly effect: EngineFact.AppliedOutcome.SpaceReset;
	  }
	| {
			readonly type: "lifecycle:settled";
			readonly cause: "expired" | "removed";
			readonly itemId: IdSchema.Type;
			readonly itemUid: IdSchema.Type;
			readonly location: BoardLocationSchema.Type;
			readonly visible: boolean;
			/** Only identities produced by this lifecycle's own outcome count as replacements. */
			readonly replacementItemIds: readonly IdSchema.Type[];
	  }
	| {
			readonly type: "autofill:admitted";
			readonly space: string;
			readonly ownerItemId: IdSchema.Type;
			readonly itemUid: IdSchema.Type;
			readonly executionUid: IdSchema.Type;
			readonly deliveries: readonly {
				readonly id: IdSchema.Type;
				readonly revision: RevisionSchema.Type;
			}[];
	  }
	| {
			readonly type: "job:admitted";
			readonly space: string;
			readonly jobId: IdSchema.Type;
			readonly ownerItemId: IdSchema.Type;
			readonly itemUid: IdSchema.Type;
			readonly executionUid: IdSchema.Type;
	  };
