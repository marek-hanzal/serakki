import { GameClock } from "~/game-time/constant/GameClock";
import type { z } from "zod";
import { match } from "ts-pattern";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import { RuleTypeOptions } from "~studio/rule/constant/RuleTypeOptions";
import type { readRuleQueryModeFn } from "~studio/rule/fn/readRuleQueryModeFn";
import type { StudioAddChoiceOption } from "~studio/studio-control/type/StudioAddChoiceOption";

const createRuleFn = (type: (typeof RuleTypeOptions)[number]["value"]): RuleSchema.Type => {
	const common = {
		not: false,
	};
	const query: z.infer<typeof ConditionQuerySchema> = {
		distance: "far",
		selector: {
			type: "item",
			itemUid: 0,
		},
	};
	return match(type)
		.returnType<RuleSchema.Type>()
		.with("in-space", () => ({
			...common,
			type: "in-space",
			spaceUid: 0,
		}))
		.with("has-counter", () => ({
			...common,
			type: "has-counter",
			counterUid: 0,
		}))
		.with("counter", () => ({
			...common,
			type: "counter",
			counterUid: 0,
			min: 1,
			minInclusive: true,
			maxInclusive: true,
		}))
		.with("exists", () => ({
			...common,
			type: "range",
			query,
			min: 1,
		}))
		.with("count", () => ({
			...common,
			type: "range",
			query,
			min: 1,
			max: 1,
		}))
		.with("range", () => ({
			...common,
			type: "range",
			query,
			min: 1,
		}))
		.with("pattern", () => ({
			...common,
			type: "pattern",
			cells: [],
		}))
		.with("atmosphere-phase", () => ({
			...common,
			type: "atmosphere-phase",
			space: {
				type: "origin",
			},
			atmosphereUid: 0,
		}))
		.with("time", () => ({
			...common,
			type: "time",
			min: 6 * GameClock.HourMs,
			max: 18 * GameClock.HourMs,
		}))
		.exhaustive();
};

/** The creation menu chooses a primitive and optional count presentation; only canonical Rules leave it. */
export const readRuleAddOptionsFn = (
	onSelectFn: (
		rule: RuleSchema.Type,
		queryMode?: readRuleQueryModeFn.QueryMode,
	) => void | boolean | Promise<boolean>,
): readonly StudioAddChoiceOption[] =>
	RuleTypeOptions.map(({ value, label, description, icon: Icon }) => ({
		id: value,
		label,
		description,
		icon: <Icon className="size-5 text-accent" />,
		onSelectFn: () =>
			onSelectFn(
				createRuleFn(value),
				match(value)
					.with("exists", "count", "range", (mode) => mode)
					.otherwise(() => undefined),
			),
	}));
