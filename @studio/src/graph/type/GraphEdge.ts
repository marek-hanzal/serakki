import type { z } from "zod";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { GraphEdgeKindSchema } from "~studio/graph/schema/GraphEdgeKindSchema";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { PatternRuleSchema } from "~/rule/schema/PatternRuleSchema";
import type { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

export interface GraphEdge {
	readonly id: string;
	readonly from: string;
	readonly to: string;
	readonly kind: GraphEdgeKindSchema.Type;
	readonly operationId?: string;
	/** Exact config path of the reference, including each distinct repeated occurrence. */
	readonly source: readonly (string | number)[];
	readonly annotations: {
		/** Authored selector shared by its expanded concrete definition participants. */
		readonly selector?: SelectorSchema.Type;
		readonly conditionField?: "available" | "runWhile" | "visible";
		readonly outcomeConditionField?: "available";
		readonly not?: boolean;
		readonly input?: z.infer<typeof InputSchema>;
		readonly condition?: Extract<
			RuleSchema.Type,
			{
				readonly type: "range";
			}
		>;
		readonly patternCell?: z.infer<typeof PatternRuleSchema>["cells"][number];
		readonly counterRule?: z.infer<typeof CounterRuleSchema>;
		readonly counterPresence?: boolean;
		readonly outcome?: OutcomeSchema.Type;
		readonly setId?: string;
		readonly outcomeForm?: OutcomePlanSchema.Type["type"];
		readonly setIndex?: number;
		readonly setWeight?: number;
		readonly alternative?: boolean;
		readonly rollId?: string;
		readonly rollIndex?: number;
		readonly chance?: number;
		readonly outcomeIndex?: number;
		readonly ruleIndex?: number;
		readonly phaseUid?: number;
		readonly inputIndex?: number;
		readonly role?: "source" | "target" | "receiver" | "current" | "assignment";
		readonly boardLocal?: boolean;
		readonly position?: {
			readonly x: number;
			readonly y: number;
		};
	};
}
