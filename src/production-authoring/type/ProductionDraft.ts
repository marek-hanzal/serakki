import type { OutcomeRollSchema } from "~/outcome/schema/OutcomeRollSchema";
import type { OutcomeRollSetSchema } from "~/outcome/schema/OutcomeRollSetSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { RollSchema } from "~/outcome/schema/RollSchema";
import type { RollSetSchema } from "~/outcome/schema/RollSetSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";

/** Local production edits may be incomplete. Canonical parsing alone grants non-empty guarantees. */
export namespace ProductionDraft {
	export type Roll = Omit<RollSchema.Type, "outcome"> & {
		readonly outcome: OutcomeSchema.Type[];
	};

	export type RollSet = Omit<RollSetSchema.Type, "roll"> & {
		readonly roll: Roll[];
	};

	export type OutcomeRoll = Omit<OutcomeRollSchema.Type, "roll"> & {
		readonly roll: Roll[];
	};

	export type OutcomeTable =
		| OutcomeRoll
		| (Omit<OutcomeRollSetSchema.Type, "sets"> & {
				readonly sets: RollSet[];
		  });

	export type Line = Omit<LineSchema.Type, "outcome"> & {
		readonly outcome?: OutcomeTable;
	};

	export type Interaction = InteractionSchema.Type;
}
