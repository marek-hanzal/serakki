import { match } from "ts-pattern";
import {
	CircleCheck,
	CircleX,
	Clock,
	CloudSun,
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
import { AtmosphereSelector } from "~/atmosphere-authoring/ui/AtmosphereSelector";
import { formatGameTimeFn } from "~/game-time/fn/formatGameTimeFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { CounterPicker } from "~/counter/ui/CounterPicker";
import { CounterRuleFields } from "~/counter/ui/CounterRuleFields";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { PatternRuleFields } from "~/rule/ui/PatternRuleFields";
import { SpaceSelector } from "~/space-authoring/ui/SpaceSelector";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import { ConditionRangeControl } from "~/production-authoring/ui/ConditionRangeControl";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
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
		value: "has-counter",
		label: "Has Counter — Self",
		description: "Check whether Self currently has a catalogue Counter.",
		icon: Gauge,
	},
	{
		value: "counter",
		label: "Counter Value — Self",
		description: "Check a Counter on the exact Item running the action.",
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
		value: "atmosphere-phase",
		label: "Atmosphere",
		description: "Require an Atmosphere, optionally at a named daily phase, in a Space.",
		icon: CloudSun,
	},
	{
		value: "time",
		label: "Time of day range",
		description: "Require a time window, including windows that cross midnight.",
		icon: Clock,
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
		.with("has-counter", () => ({
			...common,
			type: "has-counter",
			counterUid: "",
		}))
		.with("counter", () => ({
			...common,
			type: "counter",
			counterUid: "",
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
		.with("illumination", () => ({
			...common,
			type: "illumination",
			min: 0.1,
		}))
		.with("atmosphere-phase", () => ({
			...common,
			type: "atmosphere-phase",
			space: {
				type: "origin",
			},
			atmosphereUid: "",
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
			({ value }) =>
				owner === "item" ||
				(value !== "counter" && value !== "has-counter" && value !== "in-space"),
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
				<SpaceSelector
					spaces={config.spaces}
					value={rule.spaceUid}
					description="Checks where the action runs, independently of the room you are viewing. Matches any instance of the selected Space, including rooms bound to Items."
					error={readStudioFormValidationErrorFn(validationIssues, "spaceUid")}
					onChangeFn={(spaceUid) =>
						onChangeFn({
							...rule,
							spaceUid,
						})
					}
				/>
			),
		)
		.with(
			{
				type: "atmosphere-phase",
			},
			(rule) => {
				const atmosphere = config.atmospheres.find(({ uid }) => uid === rule.atmosphereUid);
				const phases = atmosphere?.lighting.phases ?? [];
				return (
					<div
						className="grid gap-3"
						data-ui="AtmospherePhaseRuleFields"
					>
						<StudioChoiceControl
							label="Check in"
							description="The physical origin is where this action runs, including Inventories. A named Space selects its global instance."
							error={readStudioFormValidationErrorFn(
								validationIssues,
								"space",
								"type",
							)}
							value={rule.space.type}
							options={[
								{
									value: "origin",
									label: "Physical origin",
									icon: MapIcon,
									description:
										"Check where this action runs, including inside an Inventory.",
								},
								{
									value: "space",
									label: "Named Space",
									icon: MapIcon,
									description: "Check the selected Space's global instance.",
								},
							]}
							onChangeFn={(type) => {
								if (type === rule.space.type) return;
								onChangeFn({
									...rule,
									space: match(type)
										.with("origin", (type) => ({
											type,
										}))
										.with("space", (type) => ({
											type,
											spaceUid: "",
										}))
										.exhaustive(),
								});
							}}
						/>
						{match(rule.space)
							.with(
								{
									type: "space",
								},
								({ spaceUid }) => (
									<SpaceSelector
										spaces={config.spaces}
										value={spaceUid}
										error={readStudioFormValidationErrorFn(
											validationIssues,
											"space",
											"spaceUid",
										)}
										onChangeFn={(spaceUid) =>
											onChangeFn({
												...rule,
												space: {
													type: "space",
													spaceUid,
												},
											})
										}
									/>
								),
							)
							.with(
								{
									type: "origin",
								},
								() => null,
							)
							.exhaustive()}
						<div className="grid grid-cols-2 gap-4">
							<AtmosphereSelector
								atmospheres={config.atmospheres}
								value={rule.atmosphereUid}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"atmosphereUid",
								)}
								onChangeFn={(atmosphereUid) => {
									if (atmosphereUid === rule.atmosphereUid) return;
									onChangeFn({
										...rule,
										atmosphereUid,
										phaseUid: undefined,
									});
								}}
							/>
							<StudioSearchCombobox
								label="Phase"
								description="Leave empty for Atmosphere only. A selected phase lasts from its start time until the next phase starts, including daily blends. Atmosphere changes are observed immediately, including during visual transitions."
								clearLabel="Use Atmosphere only"
								disabled={atmosphere === undefined}
								placeholder={
									atmosphere === undefined
										? "Choose an Atmosphere first"
										: "Atmosphere only"
								}
								emptyLabel="No matching phases"
								displaySelectedLabel
								optionContentLayout="inline"
								value={rule.phaseUid ?? ""}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"phaseUid",
								)}
								options={phases.map(({ uid, title, time }) => {
									const timeLabel = formatGameTimeFn(time);
									return {
										id: uid,
										label: phases.length === 1 ? "All day" : timeLabel,
										meta: title,
										terms: [
											uid,
											title,
											timeLabel,
										],
									};
								})}
								renderPreviewFn={() => <Clock className="size-5 text-accent" />}
								onChangeFn={(phaseUid) =>
									onChangeFn({
										...rule,
										phaseUid: phaseUid === "" ? undefined : phaseUid,
									})
								}
							/>
						</div>
					</div>
				);
			},
		)
		.with(
			{
				type: "has-counter",
			},
			(rule) => (
				<CounterPicker
					value={rule.counterUid}
					description="True when Self has this Counter. NOT checks its absence; no numeric value is read."
					error={readStudioFormValidationErrorFn(validationIssues, "counterUid")}
					onChangeFn={(counterUid) =>
						onChangeFn({
							...rule,
							counterUid,
						})
					}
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
					<SelectorControl
						label="Match by"
						referenceLabel="Selector"
						afterType={
							<QueryDistanceControl
								allowSpaces
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"query",
									"distance",
								)}
								value={rule.query.distance}
								onChangeFn={(distance) =>
									onChangeFn({
										...rule,
										query: {
											...rule.query,
											distance,
										},
									})
								}
							/>
						}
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

/** A Rule has one primitive fact, optional inversion, and one optional blocking hint. */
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
	const setHintFn = (text: string) => {
		const next = {
			...value,
		};
		if (text.trim() === "") delete next.hint;
		else next.hint = text;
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
						description: "Require this check to pass.",
					},
					{
						value: "not",
						label: "Must not be met",
						icon: CircleX,
						description: "Require this check to fail.",
					},
				]}
				onChangeFn={(polarity) =>
					onChangeFn({
						...value,
						not: polarity === "not",
					})
				}
			/>
			<StudioTextControl
				label="Hint"
				error={readStudioFormValidationErrorFn(validationIssues, "hint")}
				description="Explain what blocks this requirement when it is not met."
				name="rule-hint"
				clearLabel="Clear"
				required={false}
				value={value.hint ?? ""}
				onChangeFn={setHintFn}
			/>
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
