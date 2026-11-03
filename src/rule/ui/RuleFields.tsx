import { match, P } from "ts-pattern";
import {
	CircleCheck,
	CircleX,
	Clock,
	Gauge,
	Grid3X3,
	Hash,
	ListChecks,
	Map as MapIcon,
	MoveHorizontal,
	SearchCheck,
	Sun,
	type LucideIcon,
} from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { CounterRuleFields } from "~/counter/ui/CounterRuleFields";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { PatternRuleFields } from "~/rule/ui/PatternRuleFields";
import { LightColorRuleFields } from "~/rule/ui/LightColorRuleFields";
import { TimeFactRuleFields } from "~/rule/ui/TimeFactRuleFields";
import { SpaceSelector } from "~/space-authoring/ui/SpaceSelector";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import { ConditionRangeControl } from "~/production-authoring/ui/ConditionRangeControl";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { GameTimePeriodEnumSchema } from "~/game-time/schema/GameTimePeriodEnumSchema";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { StudioTimeInput } from "~/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

const ruleTypes = [
	{
		value: "in-space",
		label: "In Space",
		description: "Require the action's physical room to use a selected Space definition.",
		icon: MapIcon,
	},
	{
		value: "counter-self",
		label: "Counter Value — Self",
		description: "Check a Counter on the exact Item running the action.",
		icon: Gauge,
	},
	{
		value: "counter-item",
		label: "Counter Value — Item",
		description: "Find a matching Item whose Counter meets the requirement.",
		icon: Gauge,
	},
	{
		value: "exists",
		label: "Item exists",
		description: "Check whether the selected Item is in the search area.",
		icon: SearchCheck,
	},
	{
		value: "count",
		label: "Exact item count",
		description: "Require an exact number of selected Items.",
		icon: Hash,
	},
	{
		value: "range",
		label: "Item count range",
		description: "Require a minimum or maximum number of selected Items.",
		icon: MoveHorizontal,
	},
	{
		value: "pattern",
		label: "Pattern",
		description: "Match a fixed arrangement of Items and empty cells around the origin.",
		icon: Grid3X3,
	},
	{
		value: "illumination",
		label: "Illumination",
		description: "Check how much light reaches the starting cell.",
		icon: Sun,
	},
	{
		value: "light-color",
		label: "Light color",
		description: "Require a color of incident light within a chosen tolerance.",
		icon: Sun,
	},
	{
		value: "time-fact",
		label: "Time fact",
		description: "Read day, night or a special phase using a chosen Atmosphere's cycle.",
		icon: Clock,
	},
	{
		value: "time",
		label: "Time of day range",
		description: "Require a time window, including windows that cross midnight.",
		icon: Clock,
	},
	{
		value: "constant",
		label: "Fixed result",
		description: "Make this requirement always met or never met.",
		icon: CircleCheck,
	},
] as const;

const createRuleFn = (type: (typeof ruleTypes)[number]["value"]): RuleSchema.Type => {
	const common = {
		not: false,
	};
	const query: ConditionQuerySchema.Type = {
		distance: "far",
		selector: {
			type: "item",
			itemUid: "",
		},
	};
	return match(type)
		.returnType<RuleSchema.Type>()
		.with("in-space", () => ({
			...common,
			type: "in-space",
			spaceUid: "",
		}))
		.with(P.union("counter-self", "counter-item"), (targetType) => ({
			...common,
			type: "counter",
			target: match(targetType)
				.with("counter-self", () => ({
					type: "self" as const,
				}))
				.with("counter-item", () => ({
					type: "query" as const,
					query: {
						distance: "any" as const,
						selector: {
							type: "item" as const,
							itemUid: "",
						},
					},
				}))
				.exhaustive(),
			counterUid: "",
			min: 1,
			minInclusive: true,
			maxInclusive: true,
		}))
		.with("constant", () => ({
			...common,
			type: "constant",
			value: true,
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
		.with("illumination", () => ({
			...common,
			type: "illumination",
			min: 0.1,
		}))
		.with("light-color", () => ({
			...common,
			type: "light-color",
			color: "#0000FF",
			tolerance: 0.02,
		}))
		.with("time-fact", () => ({
			...common,
			type: "time-fact",
			atmosphereUid: "",
			fact: GameTimePeriodEnumSchema.enum.Day,
		}))
		.with("time", () => ({
			...common,
			type: "time",
			min: 360,
			max: 1080,
		}))
		.exhaustive();
};

export namespace RuleFields {
	export type QueryMode = "exists" | "count" | "range";
}

/** Creation aliases are editor presentation; all stored predicates use canonical count bounds. */
export const readRuleQueryModeFn = (rule: RuleSchema.Type): RuleFields.QueryMode | undefined => {
	if (rule.type !== "range") return undefined;
	if (rule.min === 1 && rule.max === undefined) return "exists";
	if (rule.min !== undefined && rule.min === rule.max) return "count";
	return "range";
};

const readRulePresentationFn = (rule: RuleSchema.Type, queryMode?: RuleFields.QueryMode) => {
	const type = match(rule)
		.with(
			{
				type: "counter",
				target: {
					type: "self",
				},
			},
			() => "counter-self" as const,
		)
		.with(
			{
				type: "counter",
				target: {
					type: "query",
				},
			},
			() => "counter-item" as const,
		)
		.with(
			{
				type: "range",
			},
			() => queryMode ?? readRuleQueryModeFn(rule),
		)
		.otherwise(({ type }) => type);
	return ruleTypes.find(({ value }) => value === type);
};

export const readRuleLabelFn = (rule: RuleSchema.Type, queryMode?: RuleFields.QueryMode): string =>
	readRulePresentationFn(rule, queryMode)?.label ?? "Rule";

export const readRuleIconFn = (
	rule: RuleSchema.Type,
	queryMode?: RuleFields.QueryMode,
): LucideIcon => readRulePresentationFn(rule, queryMode)?.icon ?? ListChecks;

/** The creation menu chooses a primitive and optional count presentation; only canonical Rules leave it. */
export const readRuleAddOptionsFn = (
	onSelectFn: (rule: RuleSchema.Type, queryMode?: RuleFields.QueryMode) => void,
	owner: "item" | "space" = "item",
): readonly ActionMenuOption[] =>
	ruleTypes
		.filter(
			({ value }) => owner === "item" || (value !== "counter-self" && value !== "in-space"),
		)
		.map(({ value, label, description, icon: Icon }) => ({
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

const RulePredicateFields = ({
	value,
	ownerItem,
	queryMode,
	onChangeFn,
	validationIssues,
}: {
	readonly value: RuleSchema.Type;
	readonly queryMode?: RuleFields.QueryMode;
	readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "title" | "counters">;
	readonly onChangeFn: (value: RuleSchema.Type) => void;
	readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
}) => {
	const { config } = useStudioProject();
	return match(value)
		.with(
			{
				type: "in-space",
			},
			(rule) => (
				<div className="grid gap-3">
					<SpaceSelector
						spaces={config.spaces}
						value={rule.spaceUid}
						error={readStudioFormValidationErrorFn(validationIssues, "spaceUid")}
						onChangeFn={(spaceUid) =>
							onChangeFn({
								...rule,
								spaceUid,
							})
						}
					/>
					<p className="text-sm leading-6 text-muted">
						Matches any physical instance using this Space definition, including rooms
						bound to Items. Checks where the action runs, independently of the viewed
						room.
					</p>
				</div>
			),
		)
		.with(
			{
				type: "light-color",
			},
			(rule) => (
				<LightColorRuleFields
					value={rule}
					onChangeFn={onChangeFn}
					validationIssues={validationIssues}
				/>
			),
		)
		.with(
			{
				type: "counter",
			},
			(rule) => (
				<CounterRuleFields
					value={rule}
					ownerItem={ownerItem}
					validationIssues={validationIssues}
					onChangeFn={(replacement) =>
						onChangeFn({
							...rule,
							...replacement,
						})
					}
				/>
			),
		)
		.with(
			{
				type: "pattern",
			},
			(rule) => (
				<PatternRuleFields
					value={rule}
					ownerItem={ownerItem}
					validationIssues={validationIssues}
					onChangeFn={(replacement) =>
						onChangeFn({
							...rule,
							...replacement,
						})
					}
				/>
			),
		)
		.with(
			{
				type: "constant",
			},
			(rule) => (
				<StudioChoiceControl
					label="Requirement is met"
					error={readStudioFormValidationErrorFn(validationIssues, "value")}
					description="This result does not depend on the game. Choosing 'Must not be met' reverses it."
					value={rule.value ? "true" : "false"}
					options={[
						{
							value: "true",
							label: "Always",
						},
						{
							value: "false",
							label: "Never",
						},
					]}
					onChangeFn={(selected) =>
						onChangeFn({
							...rule,
							value: selected === "true",
						})
					}
				/>
			),
		)
		.with(
			{
				type: "illumination",
			},
			(rule) => (
				<div className="grid grid-cols-2 gap-3">
					<StudioNumberControl
						label="Minimum illumination"
						error={readStudioFormValidationErrorFn(validationIssues, "min")}
						description="Light reaching the starting cell from ambient light and nearby sources. Leave empty for no lower limit."
						required={false}
						min={0}
						step={0.1}
						value={rule.min ?? Number.NaN}
						clearLabel="Clear"
						onChangeFn={(min) => {
							if (Number.isNaN(min)) {
								const { min: _min, ...next } = rule;
								onChangeFn(next);
								return;
							}
							const validBound = Number.isFinite(min) && min >= 0;
							onChangeFn({
								...rule,
								min,
								max:
									validBound && rule.max !== undefined && min > rule.max
										? min
										: rule.max,
							});
						}}
					/>
					<StudioNumberControl
						label="Maximum illumination"
						error={readStudioFormValidationErrorFn(validationIssues, "max")}
						description="Light reaching the starting cell from ambient light and nearby sources. Leave empty for no upper limit."
						required={false}
						min={0}
						step={0.1}
						value={rule.max ?? Number.NaN}
						clearLabel="Clear"
						onChangeFn={(max) => {
							if (Number.isNaN(max)) {
								const { max: _max, ...next } = rule;
								onChangeFn(next);
								return;
							}
							const validBound = Number.isFinite(max) && max >= 0;
							onChangeFn({
								...rule,
								min:
									validBound && rule.min !== undefined && max < rule.min
										? max
										: rule.min,
								max,
							});
						}}
					/>
				</div>
			),
		)
		.with(
			{
				type: "time-fact",
			},
			(rule) => (
				<TimeFactRuleFields
					value={rule}
					onChangeFn={onChangeFn}
					validationIssues={validationIssues}
				/>
			),
		)
		.with(
			{
				type: "time",
			},
			(rule) => {
				const fromError = readStudioFormValidationErrorFn(validationIssues, "min");
				const toError = readStudioFormValidationErrorFn(validationIssues, "max");
				return (
					<div className="grid grid-cols-2 gap-4">
						<StudioValueField
							label="From"
							error={
								fromError === undefined ? undefined : "Enter a valid time of day."
							}
							description="The first included time of day. Enter 6 for 06:00, or 06:30."
							required
						>
							<StudioTimeInput
								clearLabel="Clear"
								invalid={fromError !== undefined}
								time={rule.min}
								name="rule-time-from"
								title="From"
								onChangeFn={(min) =>
									onChangeFn({
										...rule,
										min,
									})
								}
							/>
						</StudioValueField>
						<StudioValueField
							label="To"
							error={toError === undefined ? undefined : "Enter a valid time of day."}
							description="The last included time of day. From 22:00 to 06:00 continues through midnight."
							required
						>
							<StudioTimeInput
								clearLabel="Clear"
								invalid={toError !== undefined}
								time={rule.max}
								name="rule-time-to"
								title="To"
								onChangeFn={(max) =>
									onChangeFn({
										...rule,
										max,
									})
								}
							/>
						</StudioValueField>
					</div>
				);
			},
		)
		.with(
			{
				type: "range",
			},
			(rule) => (
				<>
					<div className="grid grid-cols-2 items-start gap-4">
						<SelectorControl
							label="Item"
							error={readStudioFormValidationErrorFn(
								validationIssues,
								"query",
								"selector",
							)}
							clearLabel="Clear"
							value={rule.query.selector}
							onChangeFn={(selector) =>
								onChangeFn({
									...rule,
									query: {
										...rule.query,
										selector,
									},
								})
							}
						/>
						<QueryDistanceControl
							allowSpaces
							error={readStudioFormValidationErrorFn(
								validationIssues,
								"query",
								"distance",
							)}
							value={rule.query}
							onChangeFn={(query) =>
								onChangeFn({
									...rule,
									query,
								})
							}
						/>
					</div>
					{match(queryMode ?? readRuleQueryModeFn(rule))
						.with("count", () => (
							<StudioNumberControl
								label="Exact count"
								error={
									readStudioFormValidationErrorFn(validationIssues, "min") ??
									readStudioFormValidationErrorFn(validationIssues, "max")
								}
								clearLabel="Clear"
								min={0}
								value={rule.min ?? Number.NaN}
								onChangeFn={(count) =>
									onChangeFn({
										...rule,
										min: count,
										max: count,
									})
								}
							/>
						))
						.with("range", () => (
							<ConditionRangeControl
								value={rule}
								minimumError={readStudioFormValidationErrorFn(
									validationIssues,
									"min",
								)}
								maximumError={readStudioFormValidationErrorFn(
									validationIssues,
									"max",
								)}
								onChangeFn={(range) =>
									onChangeFn({
										...rule,
										min: range.min,
										max: range.max,
									})
								}
							/>
						))
						.otherwise(() => null)}
				</>
			),
		)
		.exhaustive();
};

/** A Rule has one primitive fact, optional inversion, and messages for both observed results. */
export const RuleFields = ({
	value,
	ownerItem,
	queryMode,
	onChangeFn,
	validationIssues = [],
}: {
	readonly value: RuleSchema.Type;
	readonly queryMode?: RuleFields.QueryMode;
	readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "title" | "counters">;
	readonly onChangeFn: (value: RuleSchema.Type) => void;
	readonly validationIssues?: ReadonlyArray<StudioFormValidationIssue>;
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
				label="This requirement…"
				error={readStudioFormValidationErrorFn(validationIssues, "not")}
				description="Choose whether this requirement must hold or whether you need the opposite. The description marks the opposite as NOT."
				value={value.not ? "not" : "direct"}
				options={[
					{
						value: "direct",
						label: "Must be met",
						icon: CircleCheck,
					},
					{
						value: "not",
						label: "Must not be met",
						icon: CircleX,
					},
				]}
				onChangeFn={(polarity) =>
					onChangeFn({
						...value,
						not: polarity === "not",
					})
				}
			/>
			<div className="grid grid-cols-2 gap-4">
				<StudioTextControl
					label="Hint for true"
					error={readStudioFormValidationErrorFn(validationIssues, "hintTrue")}
					description="Shown when this check is true, before NOT is applied."
					name="rule-hint-true"
					clearLabel="Clear"
					required={false}
					value={value.hintTrue ?? ""}
					onChangeFn={(text) => setHintFn("hintTrue", text)}
				/>
				<StudioTextControl
					label="Hint for false"
					error={readStudioFormValidationErrorFn(validationIssues, "hintFalse")}
					description="Shown when this check is false, before NOT is applied."
					name="rule-hint-false"
					clearLabel="Clear"
					required={false}
					value={value.hintFalse ?? ""}
					onChangeFn={(text) => setHintFn("hintFalse", text)}
				/>
			</div>
			<StudioFormSectionDivider
				title={readRuleLabelFn(value, queryMode)}
				icon={readRuleIconFn(value, queryMode)}
				variant="secondary"
			/>
			<RulePredicateFields
				queryMode={queryMode}
				value={value}
				ownerItem={ownerItem}
				onChangeFn={onChangeFn}
				validationIssues={validationIssues}
			/>
		</div>
	);
};
