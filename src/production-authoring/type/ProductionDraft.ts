import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { RollSchema } from "~/outcome/schema/RollSchema";
import type { RollSetSchema } from "~/outcome/schema/RollSetSchema";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";

/** Local production edits may be incomplete. Canonical parsing alone grants non-empty guarantees. */
export namespace ProductionDraft {
	export type Roll<Value extends RollSchema.Type = RollSchema.Type> =
		Value extends RollSchema.Type
			? Omit<Value, "outcome"> & {
					readonly outcome: OutcomeSchema.Type[];
				}
			: never;

	export type RollSet = Omit<RollSetSchema.Type, "roll"> & {
		readonly roll: Roll[];
	};

	export type OutcomeTable = RollSet[];

	export type Line = Omit<LineSchema.Type, "outcome"> & {
		readonly outcome?: OutcomeTable;
	};

	export type Merge<Value extends MergeSchema.Type = MergeSchema.Type> =
		Value extends MergeSchema.Type
			? Omit<Value, "outcome"> & {
					readonly outcome?: OutcomeTable;
				}
			: never;
}
