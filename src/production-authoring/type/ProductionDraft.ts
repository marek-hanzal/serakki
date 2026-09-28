import type { RuleSchema } from "~/production-line/schema/RuleSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { WhenSchema } from "~/production-condition/schema/WhenSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { RollSchema } from "~/outcome/schema/RollSchema";
import type { RollSetSchema } from "~/outcome/schema/RollSetSchema";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";

/** Local production edits may be incomplete. Canonical parsing alone grants non-empty guarantees. */
export namespace ProductionDraft {
	export type Rule<Type extends RuleSchema.Type["type"] = RuleSchema.Type["type"]> = {
		[Kind in RuleSchema.Type["type"]]: Omit<
			Extract<
				RuleSchema.Type,
				{
					type: Kind;
				}
			>,
			"when"
		> & {
			readonly when: WhenSchema.Type[];
		};
	}[Type];

	export type Outcome<Value extends OutcomeSchema.Type = OutcomeSchema.Type> =
		Value extends OutcomeSchema.Type
			? Omit<Value, "rules"> & {
					readonly rules: Rule<"enable" | "disable">[];
				}
			: never;

	export type Roll<Value extends RollSchema.Type = RollSchema.Type> =
		Value extends RollSchema.Type
			? Omit<Value, "outcome"> & {
					readonly outcome: Outcome[];
				}
			: never;

	export type RollSet = Omit<RollSetSchema.Type, "rules" | "roll"> & {
		readonly rules: Rule<"enable" | "disable">[];
		readonly roll: Roll[];
	};

	export type OutcomeTable = RollSet[];

	export type Line = Omit<LineSchema.Type, "rules" | "outcome"> & {
		readonly rules: Rule[];
		readonly outcome?: OutcomeTable;
	};

	export type Merge<Value extends MergeSchema.Type = MergeSchema.Type> =
		Value extends MergeSchema.Type
			? Omit<Value, "outcome"> & {
					readonly outcome?: OutcomeTable;
				}
			: never;
}
