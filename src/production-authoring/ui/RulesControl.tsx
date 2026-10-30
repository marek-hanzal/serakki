import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import {
	CircleCheck,
	CircleOff,
	Eye,
	EyeOff,
	Timer,
	Gauge,
	SearchCheck,
	Hash,
	MoveHorizontal,
	Layers,
} from "lucide-react";
import { match } from "ts-pattern";
import type { WhenSchema } from "~/production-condition/schema/WhenSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { RuleTypeSchema } from "~/production-line/schema/RuleTypeSchema";
import { DraftDefaults } from "~/production-authoring/ui/DraftDefaults";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { SectionEnd } from "~/ui/ui/SectionEnd";
import { ConditionDistancePresentation } from "~/item-query/ui/ConditionDistancePresentation";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioSecondsControl } from "~/studio-control/ui/StudioSecondsControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { readRequiredStudioCollectionErrorFn } from "~/studio-control/fn/readRequiredStudioCollectionErrorFn";

import type { ReactNode } from "react";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";
import { ConditionRangeControl } from "~/production-authoring/ui/ConditionRangeControl";
import { formatConditionRangeFn } from "~/production-condition/fn/formatConditionRangeFn";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioItemOptionLabel } from "~/authoring-form/ui/useStudioItemOptionLabel";

const readConditionAddOptionsFn = (
	onSelectFn: (when: WhenSchema.Type) => void,
): readonly ActionMenuOption[] => [
	{
		id: "in-stack",
		label: "In stack",
		description:
			"Match when this Item belongs to a sleeping form, including its Inventory rooms.",
		icon: <Layers className="size-5" />,
		onSelectFn: () =>
			onSelectFn({
				type: "in-stack",
			}),
	},
	{
		id: "exists",
		label: "Exists",
		description: "Match when the selected item exists in the search area.",
		icon: <SearchCheck className="size-5" />,
		onSelectFn: () =>
			onSelectFn({
				type: "exists",
				query: structuredClone(DraftDefaults.conditionQuery),
			}),
	},
	{
		id: "count",
		label: "Exact count",
		description: "Match an exact number of selected items.",
		icon: <Hash className="size-5" />,
		onSelectFn: () =>
			onSelectFn({
				type: "count",
				query: structuredClone(DraftDefaults.conditionQuery),
				count: 1,
			}),
	},
	{
		id: "range",
		label: "Count range",
		description: "Match a range of selected item counts.",
		icon: <MoveHorizontal className="size-5" />,
		onSelectFn: () =>
			onSelectFn({
				type: "range",
				query: structuredClone(DraftDefaults.conditionQuery),
				min: 1,
				max: 1,
			}),
	},
];

const readRulePresentationFn = (type: RuleTypeSchema.Type) =>
	match(type)
		.with("enable", () => ({
			label: "Enable",
			description: "Enable this when its conditions match.",
			icon: <CircleCheck className="size-4 shrink-0" />,
		}))
		.with("disable", () => ({
			label: "Disable",
			description: "Disable this when its conditions match.",
			icon: <CircleOff className="size-4 shrink-0" />,
		}))
		.with("show", () => ({
			label: "Show",
			description: "Show this production line when its conditions match.",
			icon: <Eye className="size-4 shrink-0" />,
		}))
		.with("hide", () => ({
			label: "Hide",
			description: "Hide this production line when its conditions match.",
			icon: <EyeOff className="size-4 shrink-0" />,
		}))
		.with("runtime:adjust", () => ({
			label: "Time adjustment",
			description: "Adjust this production line's running time.",
			icon: <Timer className="size-4 shrink-0" />,
		}))
		.with("runtime:multiplier", () => ({
			label: "Time multiplier",
			description: "Multiply this production line's running time.",
			icon: <Gauge className="size-4 shrink-0" />,
		}))
		.exhaustive();

const readRuleAddOptionsFn = <Type extends RuleTypeSchema.Type>(
	allowedTypes: readonly Type[],
	onSelectFn: (rule: ProductionDraft.Rule<Type>) => void,
): readonly ActionMenuOption[] =>
	allowedTypes.map((type) => {
		const { label, description, icon } = readRulePresentationFn(type);
		return {
			id: type,
			label,
			description,
			icon,
			onSelectFn: () => onSelectFn(structuredClone(DraftDefaults.rules[type])),
		};
	});

const readConditionLabelFn = (when: WhenSchema.Type): string =>
	match(when)
		.with(
			{
				type: "in-stack",
			},
			() => "In stack",
		)
		.with(
			{
				type: "exists",
			},
			() => "Exists",
		)
		.with(
			{
				type: "count",
			},
			() => "Exact count",
		)
		.with(
			{
				type: "range",
			},
			() => "Count range",
		)
		.exhaustive();

const readRuleItemUidsFn = (rule: ProductionDraft.Rule): ReadonlyArray<string> => [
	...new Set(
		rule.when
			.flatMap((when) =>
				when.type === "in-stack"
					? []
					: [
							when.query.selector.itemUid,
						],
			)
			.filter((itemUid) => itemUid.length > 0),
	),
];

const readRuleSummaryFn = (rule: ProductionDraft.Rule): string => {
	const conditionLabel = rule.when.length === 1 ? "condition" : "conditions";
	const conditionSummary = `${rule.when.length} ${conditionLabel}`;
	return match(rule)
		.with(
			{
				type: "runtime:multiplier",
			},
			({ multiplier }) => `×${multiplier} · ${conditionSummary}`,
		)
		.with(
			{
				type: "runtime:adjust",
			},
			({ adjustMs }) => `${adjustMs / 1_000}s · ${conditionSummary}`,
		)
		.with(
			{
				type: "enable",
			},
			{
				type: "disable",
			},
			{
				type: "show",
			},
			{
				type: "hide",
			},
			() => conditionSummary,
		)
		.exhaustive();
};

const RuleOption = ({
	label,
	rule,
}: {
	readonly label: string;
	readonly rule: ProductionDraft.Rule;
}) => {
	const project = useStudioProject();

	const itemUids = readRuleItemUidsFn(rule);
	return (
		<StudioCollectionOption
			label={label}
			details={<span className="text-xs text-subtle">{readRuleSummaryFn(rule)}</span>}
		>
			{itemUids.map((itemUid) => (
				<StudioItemThumbnail
					key={itemUid}
					className="rounded-md"
					materialUids={
						project.config.itemById.get(itemUid)?.artwork.default ?? [
							"",
						]
					}
					size="md"
				/>
			))}
		</StudioCollectionOption>
	);
};

const readConditionSummaryFn = (when: WhenSchema.Type): string => {
	if (when.type === "in-stack") return "This Item belongs to a sleeping form";
	const querySummary = ConditionDistancePresentation[when.query.distance].label;
	return match(when)
		.with(
			{
				type: "exists",
			},
			() => querySummary,
		)
		.with(
			{
				type: "count",
			},
			({ count }) => `${querySummary} · = ${count}`,
		)
		.with(
			{
				type: "range",
			},
			(range) => `${querySummary} · ${formatConditionRangeFn(range)}`,
		)
		.exhaustive();
};

const ConditionOption = ({
	label,
	when,
}: {
	readonly label: string;
	readonly when: WhenSchema.Type;
}) => {
	const project = useStudioProject();

	const itemUid = when.type === "in-stack" ? "" : when.query.selector.itemUid;
	return (
		<StudioCollectionOption
			label={label}
			details={<span className="text-xs text-subtle">{readConditionSummaryFn(when)}</span>}
		>
			{itemUid.length === 0 ? null : (
				<StudioItemThumbnail
					className="rounded-md"
					materialUids={
						project.config.itemById.get(itemUid)?.artwork.default ?? [
							"",
						]
					}
					size="md"
				/>
			)}
		</StudioCollectionOption>
	);
};

const WhenControl = ({
	onChangeFn,
	showBranchEnd,
	value,
}: {
	readonly onChangeFn: (when: WhenSchema.Type) => void;
	readonly showBranchEnd: boolean;
	readonly value: WhenSchema.Type;
}) => {
	const validationIssues = useFormValidationIssues(value);
	if (value.type === "in-stack")
		return (
			<div
				className="grid gap-3"
				data-ui="InStackCondition"
			>
				<p className="text-sm text-muted">
					Matches this Item's current ownership, including a sleeping Inventory owner.
					Enable requires this fact; Disable prevents activity while it matches.
				</p>
				{showBranchEnd && <SectionEnd />}
			</div>
		);

	return (
		<div className="grid min-w-0 gap-3">
			<div className="grid min-w-0 grid-cols-2 items-start gap-3">
				<SelectorControl
					error={readStudioFormValidationErrorFn(validationIssues, "query", "selector")}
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
				<div className="flex min-w-0 justify-end">
					<QueryDistanceControl
						allowSpaces
						error={readStudioFormValidationErrorFn(
							validationIssues,
							"query",
							"distance",
						)}
						value={value.query}
						onChangeFn={(query) =>
							onChangeFn({
								...value,
								query,
							})
						}
					/>
				</div>
			</div>
			{match(value)
				.with(
					{
						type: "exists",
					},
					() => null,
				)
				.with(
					{
						type: "count",
					},
					(when) => (
						<StudioNumberControl
							error={readStudioFormValidationErrorFn(validationIssues, "count")}
							label="Exact count"
							value={when.count}
							min={0}
							onChangeFn={(count) =>
								onChangeFn({
									...when,
									count,
								})
							}
						/>
					),
				)
				.with(
					{
						type: "range",
					},
					(when) => (
						<ConditionRangeControl
							minimumError={readStudioFormValidationErrorFn(validationIssues, "min")}
							maximumError={readStudioFormValidationErrorFn(validationIssues, "max")}
							value={when}
							onChangeFn={onChangeFn}
						/>
					),
				)
				.exhaustive()}
			{showBranchEnd && <SectionEnd />}
		</div>
	);
};

const RuleControl = <Rule extends ProductionDraft.Rule>({
	initialWhenIndex,
	onChangeFn,
	rule,
	ruleIndex,
	showBranchEnd,
}: {
	readonly onChangeFn: (rule: Rule) => void;
	readonly initialWhenIndex?: number;
	readonly rule: Rule;
	readonly ruleIndex: number;
	readonly showBranchEnd: boolean;
}) => {
	const validationIssues = useFormValidationIssues(rule);
	const invalidWhenFocus = useFormValidationFocus(rule, "when");
	const readItemLabelFn = useStudioItemOptionLabel();

	const onEditWhenFn = (edit: editStudioCollectionFn.Edit<WhenSchema.Type>) =>
		onChangeFn({
			...rule,
			when: editStudioCollectionFn(rule.when, edit),
		});
	return (
		<article className="grid gap-3">
			<StudioTextControl
				error={readStudioFormValidationErrorFn(validationIssues, "hint")}
				label="Hint"
				placeholder="Optional explanation shown while this rule applies"
				required={false}
				value={rule.hint ?? ""}
				onChangeFn={(hint) =>
					onChangeFn({
						...rule,
						...(hint.trim() === ""
							? {
									hint: undefined,
								}
							: {
									hint,
								}),
					})
				}
			/>
			{rule.type !== "runtime:multiplier" ? null : (
				<StudioNumberControl
					error={readStudioFormValidationErrorFn(validationIssues, "multiplier")}
					label="Time multiplier"
					value={rule.multiplier}
					min={0.01}
					step={0.01}
					onChangeFn={(multiplier) =>
						onChangeFn({
							...rule,
							multiplier,
						})
					}
				/>
			)}
			{rule.type !== "runtime:adjust" ? null : (
				<StudioSecondsControl
					error={readStudioFormValidationErrorFn(validationIssues, "adjustMs")}
					label="Time adjustment (seconds)"
					step={5}
					value={rule.adjustMs / 1_000}
					onChangeFn={(adjustSeconds) =>
						onChangeFn({
							...rule,
							adjustMs: Math.round(adjustSeconds * 1_000),
						})
					}
				/>
			)}
			<StudioCollectionSelector
				dataUi="StudioConditionsCollection"
				initialSelectedIndex={initialWhenIndex}
				key={initialWhenIndex}
				count={rule.when.length}
				error={readRequiredStudioCollectionErrorFn(
					validationIssues,
					rule.when.length,
					1,
					"Add at least one condition.",
					"when",
				)}
				itemLabelFn={(whenIndex) =>
					`Condition ${whenIndex + 1} — ${readConditionLabelFn(rule.when[whenIndex])}`
				}
				itemSearchTermsFn={(whenIndex) => {
					const when = rule.when[whenIndex];
					if (when.type === "in-stack")
						return [
							"stack",
							"sleeping",
							"ownership",
						];
					const itemUid = when.query.selector.itemUid;
					return itemUid.length === 0
						? []
						: [
								itemUid,
								readItemLabelFn(itemUid, ""),
							];
				}}
				label={`Rule ${ruleIndex + 1} conditions`}
				addOptions={readConditionAddOptionsFn((when) =>
					onEditWhenFn({
						type: "append",
						value: when,
					}),
				)}
				onRemoveFn={(index) =>
					onEditWhenFn({
						type: "remove",
						index,
					})
				}
				renderItemContentFn={(whenIndex, label) => (
					<ConditionOption
						label={label}
						when={rule.when[whenIndex]}
					/>
				)}
				focusRequest={invalidWhenFocus}
			>
				{(whenIndex) => (
					<WhenControl
						showBranchEnd={showBranchEnd}
						value={rule.when[whenIndex]}
						onChangeFn={(next) =>
							onEditWhenFn({
								type: "replace",
								index: whenIndex,
								value: next,
							})
						}
					/>
				)}
			</StudioCollectionSelector>
		</article>
	);
};

/** Assembles the shared conditional Rule collection used by lines and selected drops. */
export const RulesControl = <Type extends RuleTypeSchema.Type>({
	initialRuleIndex,
	initialWhenIndex,
	allowedTypes,
	description,
	headerVisible = true,
	label,
	onChangeFn,
	rules,
	showBranchEnd = true,
}: {
	readonly allowedTypes: ReadonlyArray<Type>;
	readonly description: ReactNode;
	readonly headerVisible?: boolean;
	readonly label?: string;
	readonly onChangeFn: (rules: ProductionDraft.Rule<NoInfer<Type>>[]) => void;
	readonly initialRuleIndex?: number;
	readonly initialWhenIndex?: number;
	readonly rules: ReadonlyArray<ProductionDraft.Rule<NoInfer<Type>>>;
	readonly showBranchEnd?: boolean;
}) => {
	const draftRules = rules;
	const invalidRuleFocus = useFormValidationFocus(rules);
	const readItemLabelFn = useStudioItemOptionLabel();

	const collectionLabel = label ?? "Rules";
	// The Studio permits an empty condition list until save validation runs.
	const onEditRuleFn = (edit: editStudioCollectionFn.Edit<ProductionDraft.Rule<Type>>) =>
		onChangeFn(editStudioCollectionFn(draftRules, edit));
	return (
		<section className="grid gap-3">
			{headerVisible ? (
				<StudioFormSectionDivider
					description={description}
					title={collectionLabel}
					variant="secondary"
				/>
			) : null}
			<StudioCollectionSelector
				dataUi="StudioRulesCollection"
				initialSelectedIndex={initialRuleIndex}
				key={initialRuleIndex}
				count={draftRules.length}
				itemLabelFn={(ruleIndex) =>
					`Rule ${ruleIndex + 1} — ${readRulePresentationFn(draftRules[ruleIndex].type).label}`
				}
				itemSearchTermsFn={(ruleIndex) =>
					readRuleItemUidsFn(draftRules[ruleIndex]).flatMap((itemUid) => [
						itemUid,
						readItemLabelFn(itemUid, ""),
					])
				}
				label={collectionLabel}
				addOptions={readRuleAddOptionsFn(allowedTypes, (rule) =>
					onEditRuleFn({
						type: "append",
						value: rule,
					}),
				)}
				onDuplicateFn={(index) =>
					onEditRuleFn({
						type: "duplicate",
						index,
						copyFn: structuredClone,
					})
				}
				onRemoveFn={(index) =>
					onEditRuleFn({
						type: "remove",
						index,
					})
				}
				renderItemContentFn={(ruleIndex, label) => (
					<RuleOption
						label={label}
						rule={draftRules[ruleIndex]}
					/>
				)}
				focusRequest={invalidRuleFocus}
			>
				{(ruleIndex) => (
					<RuleControl
						initialWhenIndex={
							ruleIndex === initialRuleIndex ? initialWhenIndex : undefined
						}
						rule={draftRules[ruleIndex]}
						ruleIndex={ruleIndex}
						showBranchEnd={showBranchEnd}
						onChangeFn={(next) =>
							onEditRuleFn({
								type: "replace",
								index: ruleIndex,
								value: next,
							})
						}
					/>
				)}
			</StudioCollectionSelector>
		</section>
	);
};
