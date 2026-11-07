import type { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import type { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import type { WeightedOutcomesSchema } from "~/outcome/schema/WeightedOutcomesSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomeRollSchema } from "~/outcome/schema/OutcomeRollSchema";
import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";
import type { WeightedOutcomeSchema } from "~/outcome/schema/WeightedOutcomeSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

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

	export type Line = Omit<LineSchema.Type, "outcome"> & {
		readonly outcome?: OutcomeTable;
	};

	export type Production = Omit<ProductionLineSchema.Type, "outcome"> & Line;

	export type WeightedLine = Omit<WeightedLinesSchema.Candidate, "outcome"> & Line;

	export type DirectOutcomeSequence = OutcomeSequence &
		Pick<DirectOutcomeSequenceSchema.Type, "available">;
	export type DirectOutcomePlan = OutcomeTable &
		Pick<DirectOutcomeSequenceSchema.Type, "available">;

	export type ImmediateAction = WeightedLine[] | DirectOutcomeSequence;
	export type IntervalAction = WeightedLine[] | DirectOutcomePlan;

	type ActionFields<Direct = DirectOutcomeSequence> =
		| Direct
		| {
				readonly type?: never;
				readonly lines: WeightedLine[];
		  };

	export type Interval = Pick<IntervalSchema.Type, "intervalMs"> &
		ActionFields<DirectOutcomePlan>;

	export type Lifetime = Pick<LifetimeSchema.Type, "durationMs"> & ActionFields;

	export type Reaction = Pick<ReactionSchema.Type, "uid" | "title" | "conditionUid"> &
		ActionFields;

	export type Interaction = Omit<InteractionSchema.Type, "dragged" | "receiver"> & {
		readonly dragged?: ImmediateAction;
		readonly receiver?: ImmediateAction;
	};
}
