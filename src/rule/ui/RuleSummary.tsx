import { Fragment, type ReactNode } from "react";
import { match } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { formatGameTimeFn } from "~/game-time/fn/formatGameTimeFn";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { ConditionDistancePresentation } from "~/item-query/ui/ConditionDistancePresentation";
import { formatConditionRangeFn } from "~/production-condition/fn/formatConditionRangeFn";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { Scrollable } from "~/ui/ui/Scrollable";

type Props = {
	readonly error?: string;
} & (
	| {
			readonly ruleSet: RuleSetSchema.Type;
			readonly condition?: never;
	  }
	| {
			readonly condition: ConditionSchema.Type;
			readonly ruleSet?: never;
	  }
);

const numberTextFn = (value: number): string =>
	Number.isFinite(value) ? String(value) : "set a number";

const timeTextFn = (value: number): string => {
	if (!GameTimeSchema.safeParse(value).success) return "set a valid time";
	const fraction = Math.round((value - Math.floor(value)) * 10_000) / 10_000;
	return fraction === 0
		? formatGameTimeFn(value)
		: `${formatGameTimeFn(value)} + ${fraction} min`;
};

const rangeTextFn = (min?: number, max?: number): string => {
	if (
		(min === undefined && max === undefined) ||
		(min !== undefined && !Number.isFinite(min)) ||
		(max !== undefined && !Number.isFinite(max))
	)
		return "set the limits";
	return formatConditionRangeFn({
		min,
		max,
	});
};

const negateFn = (content: ReactNode, not: boolean): ReactNode =>
	not ? (
		<>
			<strong className="font-semibold text-accent">NOT</strong> ({content})
		</>
	) : (
		content
	);

const ruleBodyFn = (rule: RuleSchema.Type, config: GameConfig): ReactNode => {
	const valueFn = (value: string) => (
		<strong className="font-semibold tabular-nums text-foreground">{value}</strong>
	);
	const itemFn = (uid: string) =>
		valueFn(
			config.itemById.get(uid)?.title ??
				(uid === "" ? "choose an Item" : `missing Item: ${uid}`),
		);
	return match(rule)
		.with(
			{
				type: "constant",
			},
			({ value }) => valueFn(value ? "TRUE" : "FALSE"),
		)
		.with(
			{
				type: "in-stack",
			},
			() => (
				<>
					the Item belongs to a sleeping form (held materials and nested Inventories
					included)
				</>
			),
		)
		.with(
			{
				type: "exists",
			},
			({ query }) => (
				<>
					{itemFn(query.selector.itemUid)} is present{" "}
					{ConditionDistancePresentation[query.distance].phrase}
				</>
			),
		)
		.with(
			{
				type: "count",
			},
			({ query, count }) => (
				<>
					the count of {itemFn(query.selector.itemUid)}{" "}
					{ConditionDistancePresentation[query.distance].phrase} equals{" "}
					{valueFn(numberTextFn(count))}
				</>
			),
		)
		.with(
			{
				type: "range",
			},
			({ query, min, max }) => (
				<>
					the count of {itemFn(query.selector.itemUid)}{" "}
					{ConditionDistancePresentation[query.distance].phrase} is{" "}
					{valueFn(rangeTextFn(min, max))} (inclusive)
				</>
			),
		)
		.with(
			{
				type: "illumination",
			},
			({ min, max }) => (
				<>light at the starting cell is {valueFn(rangeTextFn(min, max))} (inclusive)</>
			),
		)
		.with(
			{
				type: "time",
			},
			({ min, max }) =>
				min === max && GameTimeSchema.safeParse(min).success ? (
					<>game time is exactly {valueFn(timeTextFn(min))}</>
				) : (
					<>
						game time is between {valueFn(timeTextFn(min))} and{" "}
						{valueFn(timeTextFn(max))} (inclusive{min > max ? "; across midnight" : ""})
					</>
				),
		)
		.exhaustive();
};

const ruleSetBodyFn = (ruleSet: RuleSetSchema.Type, config: GameConfig): ReactNode =>
	ruleSet.rules.length === 0 ? (
		<em>add a Rule</em>
	) : (
		ruleSet.rules.map((rule, index) => (
			<Fragment key={index}>
				{index === 0 ? null : <span className="font-medium text-foreground"> and </span>}
				{negateFn(ruleBodyFn(rule, config), rule.not)}
			</Fragment>
		))
	);

const conditionBodyFn = (condition: ConditionSchema.Type, config: GameConfig): ReactNode =>
	condition.ruleSets.map((reference, index) => {
		const ruleSet = config.ruleSets.find(({ uid }) => uid === reference.ruleSetUid);
		const content =
			ruleSet === undefined ? (
				<em>
					{reference.ruleSetUid === ""
						? "choose a RuleSet"
						: `missing RuleSet: ${reference.ruleSetUid}`}
				</em>
			) : (
				<>
					<strong className="font-semibold text-foreground">“{ruleSet.title}”</strong>:{" "}
					{ruleSetBodyFn(ruleSet, config)}
				</>
			);
		return (
			<Fragment key={index}>
				{index === 0 ? null : <span className="font-medium text-foreground"> or </span>}
				{reference.not ? negateFn(content, true) : <>({content})</>}
			</Fragment>
		);
	});

/** Prose projects the draft, never Board state; the fixed viewport also contains validation feedback. */
export const RuleSummary = (props: Props) => {
	const { config } = useStudioProject();
	const empty =
		props.ruleSet === undefined
			? props.condition.ruleSets.length === 0
			: props.ruleSet.rules.length === 0;
	const emptyText =
		props.ruleSet === undefined
			? "Add a RuleSet to describe this Condition."
			: "Add a Rule to describe this RuleSet.";
	return (
		<StudioValueField
			as="div"
			label="Meaning"
			dataUi="RuleSummary"
		>
			<Scrollable
				axis="vertical"
				className="h-28 rounded-lg border border-line bg-surface-raised px-3 py-2 [scrollbar-gutter:stable]"
				data-ui="RuleSummaryContent"
			>
				{props.error === undefined ? null : (
					<p
						className="mb-1 text-xs leading-5 text-danger"
						data-ui="RuleSummaryValidationError"
					>
						Draft incomplete: {props.error}
					</p>
				)}
				<p className="text-sm leading-6 text-muted [overflow-wrap:anywhere]">
					{empty ? (
						emptyText
					) : (
						<>
							<span className="font-medium text-foreground">Passes when </span>
							{props.ruleSet === undefined
								? conditionBodyFn(props.condition, config)
								: ruleSetBodyFn(props.ruleSet, config)}
							.
						</>
					)}
				</p>
			</Scrollable>
		</StudioValueField>
	);
};
