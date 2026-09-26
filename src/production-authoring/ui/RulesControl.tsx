import { editEditorCollectionFn } from "~/editor-control/fn/editEditorCollectionFn";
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
} from "lucide-react";
import { match } from "ts-pattern";

import type { WhenSchema } from "~/production-condition/schema/WhenSchema";
import type { RuleSchema as LineRuleSchema } from "~/production-line/schema/RuleSchema";
import type { RuleTypeSchema } from "~/production-line/schema/RuleTypeSchema";
import { DraftDefaults } from "~/production-authoring/ui/DraftDefaults";
import { BoardDistanceControl } from "~/production-authoring/ui/BoardDistanceControl";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { EditorCollectionSelector } from "~/editor-control/ui/EditorCollectionSelector";
import { EditorFormSectionDivider } from "~/editor-control/ui/EditorFormSectionDivider";
import { SectionEnd } from "~/ui/ui/SectionEnd";
import { BoardDistancePresentation } from "~/item-query/ui/QueryPresentation";
import {
	EditorNumberControl,
	EditorSecondsControl,
	EditorTextControl,
} from "~/editor-control/ui/EditorValueControls";
import {
	useFormValidationFocusIndex,
	useFormValidationIssues,
} from "~/item-authoring/ui/useFormValidationIssues";
import { readEditorFormValidationErrorFn } from "~/editor-control/fn/readEditorFormValidationErrorFn";
import { readRequiredEditorCollectionErrorFn } from "~/editor-control/fn/readRequiredEditorCollectionErrorFn";
import { useTranslator } from "~/translation/ui/useTranslator";
import type { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import type { ReactNode } from "react";
import type { ActionMenuOption } from "~/ui/ui/ActionMenu";
import { QuantityFields } from "~/production-authoring/ui/QuantityControl";
import { EditorCollectionOption } from "~/editor-control/ui/EditorCollectionOption";
import { EditorItemThumbnail } from "~/authoring-form/ui/EditorItemThumbnail";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorItemOptionLabel } from "~/authoring-form/ui/useEditorItemSearchOptions";

/** Conditions may be temporarily empty in the Editor; save validation owns non-emptiness. */
type DraftRule<Value extends LineRuleSchema.Type = LineRuleSchema.Type> =
	Value extends LineRuleSchema.Type
		? Omit<Value, "when"> & {
				readonly when: WhenSchema.Type[];
			}
		: never;

const createRuleFn = (type: RuleTypeSchema.Type): DraftRule =>
	match(type)
		.returnType<DraftRule>()
		.with("enable", "disable", "show", "hide", (type) => ({
			type,
			when: [],
		}))
		.with("runtime:adjust", (type) => ({
			type,
			when: [],
			adjustMs: 0,
		}))
		.with("runtime:multiplier", (type) => ({
			type,
			when: [],
			multiplier: 1,
		}))
		.exhaustive();

const readConditionAddOptionsFn = (
	translator: createTranslatorFn.Translator,
	onSelectFn: (when: WhenSchema.Type) => void,
): readonly ActionMenuOption[] => [
	{
		id: "exists",
		label: translator.textFn("Exists"),
		description: translator.textFn("Match when the selected item exists in the search area."),
		icon: <SearchCheck className="size-5" />,
		onSelectFn: () =>
			onSelectFn({
				type: "exists",
				query: structuredClone(DraftDefaults.conditionQuery),
			}),
	},
	{
		id: "count",
		label: translator.textFn("Exact count"),
		description: translator.textFn("Match an exact number of selected items."),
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
		label: translator.textFn("Count range"),
		description: translator.textFn("Match a range of selected item counts."),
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

/** Literal translations stay at the presentation owner so catalog sync can discover them. */
const readRulePresentationFn = (
	type: RuleTypeSchema.Type,
	translator: createTranslatorFn.Translator,
) =>
	match(type)
		.with("enable", () => ({
			label: translator.textFn("Enable"),
			description: translator.textFn("Enable this when its conditions match."),
			icon: <CircleCheck className="size-4 shrink-0" />,
		}))
		.with("disable", () => ({
			label: translator.textFn("Disable"),
			description: translator.textFn("Disable this when its conditions match."),
			icon: <CircleOff className="size-4 shrink-0" />,
		}))
		.with("show", () => ({
			label: translator.textFn("Show"),
			description: translator.textFn("Show this production line when its conditions match."),
			icon: <Eye className="size-4 shrink-0" />,
		}))
		.with("hide", () => ({
			label: translator.textFn("Hide"),
			description: translator.textFn("Hide this production line when its conditions match."),
			icon: <EyeOff className="size-4 shrink-0" />,
		}))
		.with("runtime:adjust", () => ({
			label: translator.textFn("Runtime adjustment"),
			description: translator.textFn("Adjust this production line's running time."),
			icon: <Timer className="size-4 shrink-0" />,
		}))
		.with("runtime:multiplier", () => ({
			label: translator.textFn("Runtime multiplier"),
			description: translator.textFn("Multiply this production line's running time."),
			icon: <Gauge className="size-4 shrink-0" />,
		}))
		.exhaustive();

const readRuleAddOptionsFn = (
	allowedTypes: readonly RuleTypeSchema.Type[],
	translator: createTranslatorFn.Translator,
	onSelectFn: (rule: DraftRule) => void,
): readonly ActionMenuOption[] =>
	allowedTypes.map((type) => {
		const { label, description, icon } = readRulePresentationFn(type, translator);
		return {
			id: type,
			label,
			description,
			icon,
			onSelectFn: () => onSelectFn(createRuleFn(type)),
		};
	});

const readConditionLabelFn = (
	when: WhenSchema.Type,
	translator: createTranslatorFn.Translator,
): string =>
	match(when)
		.with(
			{
				type: "exists",
			},
			() => translator.textFn("Exists"),
		)
		.with(
			{
				type: "count",
			},
			() => translator.textFn("Exact count"),
		)
		.with(
			{
				type: "range",
			},
			() => translator.textFn("Count range"),
		)
		.exhaustive();

const readRuleItemUidsFn = (rule: DraftRule): ReadonlyArray<string> => [
	...new Set(
		rule.when
			.map((when) => when.query.selector.itemUid)
			.filter((itemUid) => itemUid.length > 0),
	),
];

const readRuleSummaryFn = (rule: DraftRule, translator: createTranslatorFn.Translator): string => {
	const conditionLabel =
		rule.when.length === 1 ? translator.textFn("condition") : translator.textFn("conditions");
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

const RuleOption = ({ label, rule }: { readonly label: string; readonly rule: DraftRule }) => {
	const project = useEditorProject();
	const translator = useTranslator();
	const itemUids = readRuleItemUidsFn(rule);
	return (
		<EditorCollectionOption
			label={label}
			details={
				<span className="text-xs text-subtle">{readRuleSummaryFn(rule, translator)}</span>
			}
		>
			{itemUids.map((itemUid) => (
				<EditorItemThumbnail
					key={itemUid}
					className="rounded-md"
					resourceUids={
						project.config.items[itemUid]?.artwork.default ?? [
							"",
						]
					}
					size="md"
				/>
			))}
		</EditorCollectionOption>
	);
};

const readConditionSummaryFn = (
	when: WhenSchema.Type,
	translator: createTranslatorFn.Translator,
): string => {
	const querySummary = translator.textFn(BoardDistancePresentation[when.query.distance].label);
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
			({ min, max }) => `${querySummary} · ${min}–${max}`,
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
	const project = useEditorProject();
	const translator = useTranslator();
	const itemUid = when.query.selector.itemUid;
	return (
		<EditorCollectionOption
			label={label}
			details={
				<span className="text-xs text-subtle">
					{readConditionSummaryFn(when, translator)}
				</span>
			}
		>
			{itemUid.length === 0 ? null : (
				<EditorItemThumbnail
					className="rounded-md"
					resourceUids={
						project.config.items[itemUid]?.artwork.default ?? [
							"",
						]
					}
					size="md"
				/>
			)}
		</EditorCollectionOption>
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
	const translator = useTranslator();
	return (
		<div className="grid min-w-0 gap-3">
			<div className="grid min-w-0 grid-cols-2 items-start gap-3">
				<SelectorControl
					error={readEditorFormValidationErrorFn(validationIssues, "query", "selector")}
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
					<BoardDistanceControl
						error={readEditorFormValidationErrorFn(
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
						<EditorNumberControl
							error={readEditorFormValidationErrorFn(validationIssues, "count")}
							label={translator.textFn("Exact count")}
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
						<div className="grid grid-cols-2 gap-3">
							<QuantityFields
								minimumError={readEditorFormValidationErrorFn(
									validationIssues,
									"min",
								)}
								maximumError={readEditorFormValidationErrorFn(
									validationIssues,
									"max",
								)}
								minimumLabel={translator.textFn("Minimum count")}
								maximumLabel={translator.textFn("Maximum count")}
								minimumValue={0}
								value={when}
								onChangeFn={(range) =>
									onChangeFn({
										...when,
										...range,
									})
								}
							/>
						</div>
					),
				)
				.exhaustive()}
			{showBranchEnd && <SectionEnd />}
		</div>
	);
};

const RuleControl = ({
	initialWhenIndex,
	onChangeFn,
	rule,
	ruleIndex,
	showBranchEnd,
}: {
	readonly onChangeFn: (rule: DraftRule) => void;
	readonly initialWhenIndex?: number;
	readonly rule: DraftRule;
	readonly ruleIndex: number;
	readonly showBranchEnd: boolean;
}) => {
	const validationIssues = useFormValidationIssues(rule);
	const invalidWhenIndex = useFormValidationFocusIndex(rule, "when");
	const readItemLabelFn = useEditorItemOptionLabel();
	const translator = useTranslator();
	const onEditWhenFn = (edit: editEditorCollectionFn.Edit<WhenSchema.Type>) =>
		onChangeFn({
			...rule,
			when: editEditorCollectionFn(rule.when, edit),
		});
	return (
		<article className="grid gap-3">
			<EditorTextControl
				error={readEditorFormValidationErrorFn(validationIssues, "hint")}
				label={translator.textFn("Hint")}
				placeholder={translator.textFn(
					"Optional explanation shown while this rule applies",
				)}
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
				<EditorNumberControl
					error={readEditorFormValidationErrorFn(validationIssues, "multiplier")}
					label={translator.textFn("Runtime multiplier")}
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
				<EditorSecondsControl
					error={readEditorFormValidationErrorFn(validationIssues, "adjustMs")}
					label={translator.textFn("Runtime adjustment (seconds)")}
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
			<EditorCollectionSelector
				dataUi="EditorConditionsCollection"
				initialSelectedIndex={initialWhenIndex}
				key={initialWhenIndex}
				count={rule.when.length}
				error={readRequiredEditorCollectionErrorFn(
					validationIssues,
					rule.when.length,
					1,
					translator.textFn("Add at least one condition."),
					"when",
				)}
				itemLabelFn={(whenIndex) =>
					`${translator.textFn("Condition")} ${whenIndex + 1} — ${readConditionLabelFn(rule.when[whenIndex], translator)}`
				}
				itemSearchTermsFn={(whenIndex) => {
					const itemUid = rule.when[whenIndex].query.selector.itemUid;
					return itemUid.length === 0
						? []
						: [
								itemUid,
								readItemLabelFn(itemUid, ""),
							];
				}}
				label={`${translator.textFn("Rule")} ${ruleIndex + 1} ${translator.textFn("conditions")}`}
				addOptions={readConditionAddOptionsFn(translator, (when) =>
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
				selectedIndex={invalidWhenIndex}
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
			</EditorCollectionSelector>
		</article>
	);
};

/** Assembles the shared conditional Rule collection used by lines and selected drops. */
export const RulesControl = ({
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
	readonly allowedTypes: ReadonlyArray<RuleTypeSchema.Type>;
	readonly description: ReactNode;
	readonly headerVisible?: boolean;
	readonly label?: string;
	readonly onChangeFn: (rules: LineRuleSchema.Type[]) => void;
	readonly initialRuleIndex?: number;
	readonly initialWhenIndex?: number;
	readonly rules: ReadonlyArray<LineRuleSchema.Type>;
	readonly showBranchEnd?: boolean;
}) => {
	const draftRules: readonly DraftRule[] = rules;
	const invalidRuleIndex = useFormValidationFocusIndex(rules as object);
	const readItemLabelFn = useEditorItemOptionLabel();
	const translator = useTranslator();
	const collectionLabel = label ?? translator.textFn("Rules");
	// The Editor permits an empty condition list until save validation runs.
	const onEditRuleFn = (edit: editEditorCollectionFn.Edit<DraftRule>) =>
		onChangeFn(editEditorCollectionFn(draftRules, edit) as LineRuleSchema.Type[]);
	return (
		<section className="grid gap-3">
			{headerVisible ? (
				<EditorFormSectionDivider
					description={description}
					title={collectionLabel}
					variant="secondary"
				/>
			) : null}
			<EditorCollectionSelector
				dataUi="EditorRulesCollection"
				initialSelectedIndex={initialRuleIndex}
				key={initialRuleIndex}
				count={draftRules.length}
				itemLabelFn={(ruleIndex) =>
					`${translator.textFn("Rule")} ${ruleIndex + 1} — ${readRulePresentationFn(draftRules[ruleIndex].type, translator).label}`
				}
				itemSearchTermsFn={(ruleIndex) =>
					readRuleItemUidsFn(draftRules[ruleIndex]).flatMap((itemUid) => [
						itemUid,
						readItemLabelFn(itemUid, ""),
					])
				}
				label={collectionLabel}
				addOptions={readRuleAddOptionsFn(allowedTypes, translator, (rule) =>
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
				selectedIndex={invalidRuleIndex}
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
			</EditorCollectionSelector>
		</section>
	);
};
