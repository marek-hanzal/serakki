import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { GraphEdgeKindSchema } from "~/graph/schema/GraphEdgeKindSchema";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { PatternRuleSchema } from "~/rule/schema/PatternRuleSchema";
import type { ProductionConditionFields } from "~/production/constant/ProductionConditionFields";
import type { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import type { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";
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
		readonly conditionField?:
			| (typeof LineConditionFields)[number]
			| (typeof ProductionConditionFields)[number];
		readonly outcomeConditionField?: (typeof OutcomeConditionFields)[number];
		readonly influenceIndex?: number;
		readonly not?: boolean;
		readonly timeFact?: Extract<
			RuleSchema.Type,
			{
				type: "time-fact";
			}
		>["fact"];
		readonly input?: InputSchema.Type;
		readonly condition?: Extract<
			RuleSchema.Type,
			{
				readonly type: "range";
			}
		>;
		readonly patternCell?: PatternRuleSchema.Type["cells"][number];
		readonly counterRule?: CounterRuleSchema.Type;
		readonly outcome?: OutcomeSchema.Type;
		readonly setId?: string;
		readonly outcomeForm?: OutcomeTableSchema.Type["type"];
		readonly setIndex?: number;
		readonly setWeight?: number;
		readonly alternative?: boolean;
		readonly rollId?: string;
		readonly rollIndex?: number;
		readonly chance?: number;
		readonly outcomeIndex?: number;
		readonly ruleIndex?: number;
		readonly whenIndex?: number;
		readonly inputIndex?: number;
		readonly role?: "source" | "target" | "receiver" | "current" | "assignment";
		readonly boardLocal?: boolean;
		readonly position?: {
			readonly x: number;
			readonly y: number;
		};
	};
}
