import type { OutcomeRollSchema } from "~/outcome/schema/OutcomeRollSchema";
import type { OutcomeRollSetSchema } from "~/outcome/schema/OutcomeRollSetSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { RollSchema } from "~/outcome/schema/RollSchema";
import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";
import type { OutcomeSetSchema } from "~/outcome/schema/OutcomeSetSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { LifetimeSchema } from "~/item-schedule/schema/LifetimeSchema";
import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import type { ProductionSchema } from "~/production/schema/ProductionSchema";

/** Local production edits may be incomplete. Canonical parsing alone grants non-empty guarantees. */
export namespace ProductionDraft {
	export type Roll = Omit<RollSchema.Type, "outcome"> & {
		readonly outcome: OutcomeSchema.Type[];
	};

	export type OutcomeSequence = Omit<OutcomeSequenceSchema.Type, "outcome"> & {
		readonly outcome: OutcomeSchema.Type[];
	};

	export type OutcomeRoll = Omit<OutcomeRollSchema.Type, "roll"> & {
		readonly roll: Roll[];
	};

	export type OutcomeSet = (OutcomeSequence | OutcomeRoll) &
		Pick<OutcomeSetSchema.Type, "weight" | "available">;

	export type OutcomeTable =
		| OutcomeSequence
		| OutcomeRoll
		| (Omit<OutcomeRollSetSchema.Type, "sets"> & {
				readonly sets: OutcomeSet[];
		  });

	export type Line = Omit<LineSchema.Type, "outcome"> & {
		readonly outcome?: OutcomeTable;
	};

	export type Production = Omit<ProductionSchema.Type, "line"> & {
		readonly line: Line;
	};

	export type WeightedLine = Omit<WeightedLinesSchema.Candidate, "line"> & {
		readonly line: Line;
	};

	export type Reaction = Omit<ReactionSchema.Type, "lines"> & {
		readonly lines: WeightedLine[];
	};

	export type Interval = Omit<IntervalSchema.Type, "lines"> & {
		readonly lines: WeightedLine[];
	};

	export type Lifetime = Omit<LifetimeSchema.Type, "lines"> & {
		readonly lines: WeightedLine[];
	};

	export type Interaction = Omit<InteractionSchema.Type, "dragged" | "receiver"> & {
		readonly dragged?: WeightedLine[];
		readonly receiver?: WeightedLine[];
	};
}
