import type { z } from "zod";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import type { PatternRuleSchema } from "~/rule/schema/PatternRuleSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { itemFn } from "../../world/fn/itemFn";

/** Binds each spatial Condition to its own Counter Outcome in the same Interval pulse. */
export const createRangeProbeFn = ({
	itemUid,
	title,
	groupUid,
	intervalUid,
	ranges,
	patterns = [],
}: {
	itemUid: number;
	title: string;
	groupUid: number;
	intervalUid: number;
	ranges: readonly {
		query: z.input<typeof ConditionQuerySchema>;
		count: number;
		title: string;
		conditionUid: number;
		counterUid: number;
	}[];
	patterns?: readonly {
		root: z.input<typeof PatternRuleSchema>;
		title: string;
		conditionUid: number;
		counterUid: number;
	}[];
}) => {
	const gates = [
		...ranges.map(({ query, count, ...gate }) => ({
			...gate,
			root: {
				type: "range" as const,
				query,
				min: count,
				max: count,
			},
		})),
		...patterns,
	];
	return {
		...itemFn(itemUid, title),
		groups: [
			groupUid,
		],
		counters: gates.map(({ counterUid }) => ({
			uid: counterUid,
			initial: 0,
			min: 0,
		})),
		conditions: gates.map(({ root, title, conditionUid }) => ({
			uid: conditionUid,
			title,
			root,
		})),
		interval: [
			{
				uid: intervalUid,
				intervalMs: SimulationStepMs,
				type: "sequence",
				outcome: gates.map(({ conditionUid, counterUid }) => ({
					type: "counter" as const,
					available: conditionUid,
					counterUid,
					delta: 1,
				})),
			},
		],
	} satisfies z.input<ItemSchema>;
};
