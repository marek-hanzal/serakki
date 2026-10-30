import { match } from "ts-pattern";
import { CircleCheck, Hash, Layers, MoveHorizontal, SearchCheck } from "lucide-react";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { DraftDefaults } from "~/production-authoring/ui/DraftDefaults";
import { ConditionRangeControl } from "~/production-authoring/ui/ConditionRangeControl";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioTextAreaControl } from "~/studio-control/ui/StudioTextAreaControl";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

const ruleTypes = [
	{
		value: "constant",
		label: "Constant",
		description: "Always pass or never pass.",
		icon: <CircleCheck className="size-5" />,
	},
	{
		value: "exists",
		label: "Item exists",
		description: "Check whether the selected Item is in the search area.",
		icon: <SearchCheck className="size-5" />,
	},
	{
		value: "count",
		label: "Exact item count",
		description: "Require an exact number of selected Items.",
		icon: <Hash className="size-5" />,
	},
	{
		value: "range",
		label: "Item count range",
		description: "Require a minimum or maximum number of selected Items.",
		icon: <MoveHorizontal className="size-5" />,
	},
	{
		value: "in-stack",
		label: "In stack",
		description: "Check whether this Item is tucked away in a stack.",
		icon: <Layers className="size-5" />,
	},
] as const;

const createRuleFn = (type: RuleSchema.Type["type"]): RuleSchema.Type => {
	const common = {
		not: false,
	};
	const query = structuredClone(DraftDefaults.conditionQuery);
	return match(type)
		.returnType<RuleSchema.Type>()
		.with("constant", () => ({
			...common,
			type: "constant",
			value: true,
		}))
		.with("exists", () => ({
			...common,
			type: "exists",
			query,
		}))
		.with("count", () => ({
			...common,
			type: "count",
			query,
			count: 1,
		}))
		.with("range", () => ({
			...common,
			type: "range",
			query,
			min: 1,
		}))
		.with("in-stack", () => ({
			...common,
			type: "in-stack",
		}))
		.exhaustive();
};

export const readRuleLabelFn = (rule: RuleSchema.Type): string =>
	ruleTypes.find(({ value }) => value === rule.type)?.label ?? "Rule";

/** The creation menu owns type choice; an existing Rule keeps its primitive type. */
export const readRuleAddOptionsFn = (
	onSelectFn: (rule: RuleSchema.Type) => void,
): readonly ActionMenuOption[] =>
	ruleTypes.map(({ value, label, description, icon }) => ({
		id: value,
		label,
		description,
		icon,
		onSelectFn: () => onSelectFn(createRuleFn(value)),
	}));

const RulePredicateFields = ({
	value,
	onChangeFn,
}: {
	readonly value: RuleSchema.Type;
	readonly onChangeFn: (value: RuleSchema.Type) => void;
}) => {
	if (value.type === "constant")
		return (
			<StudioChoiceControl
				label="Constant value"
				description="Use True to always pass, or False to never pass."
				value={value.value ? "true" : "false"}
				options={[
					{
						value: "true",
						label: "True",
					},
					{
						value: "false",
						label: "False",
					},
				]}
				onChangeFn={(selected) =>
					onChangeFn({
						...value,
						value: selected === "true",
					})
				}
			/>
		);
	if (value.type === "in-stack")
		return (
			<p className="rounded-lg border border-line bg-surface-raised p-4 text-sm leading-6 text-muted">
				Checks whether this Item is tucked away in a stack, or inside an Inventory carried
				by a sleeping Item. The visible top of a stack does not count.
			</p>
		);
	return (
		<>
			<div className="grid grid-cols-2 items-start gap-4">
				<SelectorControl
					label="Item"
					value={value.query.selector}
					onChangeFn={(selector) =>
						onChangeFn({
							...value,
							query: {
								...value.query,
								selector,
							},
						})
					}
				/>
				<QueryDistanceControl
					allowSpaces
					value={value.query}
					onChangeFn={(query) =>
						onChangeFn({
							...value,
							query,
						})
					}
				/>
			</div>
			{value.type === "count" ? (
				<StudioNumberControl
					label="Exact count"
					min={0}
					value={value.count}
					onChangeFn={(count) =>
						onChangeFn({
							...value,
							count,
						})
					}
				/>
			) : null}
			{value.type === "range" ? (
				<ConditionRangeControl
					value={value}
					onChangeFn={(range) =>
						onChangeFn({
							...value,
							min: range.min,
							max: range.max,
						})
					}
				/>
			) : null}
		</>
	);
};

/** A Rule has one primitive fact, optional inversion, and messages for both observed results. */
export const RuleFields = ({
	value,
	onChangeFn,
}: {
	readonly value: RuleSchema.Type;
	readonly onChangeFn: (value: RuleSchema.Type) => void;
}) => {
	const setHintFn = (field: "hintTrue" | "hintFalse", text: string) => {
		const next = {
			...value,
		};
		if (text.trim() === "") delete next[field];
		else next[field] = text;
		onChangeFn(next);
	};
	return (
		<div
			className="grid min-w-0 gap-5"
			data-ui="RuleFields"
		>
			<StudioChoiceControl
				label="Result"
				description="Turn on NOT to require the opposite."
				value={value.not ? "not" : "direct"}
				options={[
					{
						value: "direct",
						label: "Use result",
					},
					{
						value: "not",
						label: "NOT result",
					},
				]}
				onChangeFn={(polarity) =>
					onChangeFn({
						...value,
						not: polarity === "not",
					})
				}
			/>
			<RulePredicateFields
				value={value}
				onChangeFn={onChangeFn}
			/>
			<div className="grid grid-cols-2 gap-4 border-t border-line pt-4">
				<StudioTextAreaControl
					label="Hint for true"
					description="Shown when this check is true, before NOT is applied."
					name="rule-hint-true"
					required={false}
					rows={2}
					value={value.hintTrue ?? ""}
					onChangeFn={(text) => setHintFn("hintTrue", text)}
				/>
				<StudioTextAreaControl
					label="Hint for false"
					description="Shown when this check is false, before NOT is applied."
					name="rule-hint-false"
					required={false}
					rows={2}
					value={value.hintFalse ?? ""}
					onChangeFn={(text) => setHintFn("hintFalse", text)}
				/>
			</div>
		</div>
	);
};
