import type { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";
import type { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import type { WeightedOutcomesSchema } from "~/outcome/schema/WeightedOutcomesSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomeRollSchema } from "~/outcome/schema/OutcomeRollSchema";
import type { WeightedOutcomeSchema } from "~/outcome/schema/WeightedOutcomeSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";

/** Local production edits may be incomplete. Canonical parsing alone grants non-empty guarantees. */
export namespace ProductionDraft {
	export type Roll = Omit<OutcomeRollSchema.Type, "outcome"> & {
		readonly outcome: OutcomeSchema.Type[];
	};

	export type OutcomeSequence = Omit<OutcomeSequenceSchema.Type, "outcome"> & {
		readonly outcome: OutcomeSchema.Type[];
	};

	export type OutcomeRoll = Omit<OutcomeRollsSchema.Type, "roll"> & {
		readonly roll: Roll[];
	};

	export type OutcomeSet = (OutcomeSequence | OutcomeRoll) &
		Pick<WeightedOutcomeSchema.Type, "weight" | "available">;

	export type OutcomeTable =
		| OutcomeSequence
		| OutcomeRoll
		| (Omit<WeightedOutcomesSchema.Type, "sets"> & {
				readonly sets: OutcomeSet[];
		  });

	export type Line = Pick<
		ProductionLineSchema.Type,
		"uid" | "title" | "description" | "input"
	> & {
		readonly outcome?: OutcomeTable;
	};

	export type Production = Omit<ProductionLineSchema.Type, "outcome"> & Line;

	export type InteractionBranch = OutcomeTable & Pick<InteractionBranchSchema.Type, "available">;

	export type Interval = Pick<IntervalSchema.Type, "uid" | "intervalMs" | "available"> &
		(
			| OutcomeTable
			| {
					readonly type?: never;
			  }
		);

	export type Reaction = Pick<
		ReactionSchema.Type,
		"uid" | "title" | "conditionUid" | "available"
	> &
		(
			| OutcomeTable
			| {
					readonly type?: never;
			  }
		);

	export type Interaction = Omit<InteractionSchema.Type, "dragged" | "receiver"> & {
		readonly dragged?: InteractionBranch;
		readonly receiver?: InteractionBranch;
	};
}
