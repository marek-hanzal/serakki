import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import type { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { CircleCheck, Dice5 } from "lucide-react";
import { useStudioItemOptionLabel } from "~/authoring-form/ui/useStudioItemOptionLabel";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { readRequiredStudioCollectionErrorFn } from "~/studio-control/fn/readRequiredStudioCollectionErrorFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { readOutcomeCollectionSummaryFn } from "~/production-authoring/fn/readOutcomeCollectionSummaryFn";
import { DraftDefaults } from "~/production-authoring/ui/DraftDefaults";
import { OutcomeOption } from "~/production-authoring/ui/OutcomeOption";
import { RollControl } from "~/production-authoring/ui/RollControl";
import { Mx } from "~/translation/ui/Mx";
import { useTranslator } from "~/translation/ui/useTranslator";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

const RollTypeLabelByType = {
	chance: "Chance",
	guaranteed: "Guaranteed",
} as const satisfies Record<ProductionDraft.Roll["type"], string>;

const readRollAddOptionsFn = (
	translator: createTranslatorFn.Translator,
	onSelectFn: (roll: ProductionDraft.Roll) => void,
): readonly ActionMenuOption[] => [
	{
		id: "guaranteed",
		label: translator.textFn("Guaranteed"),
		description: translator.textFn("Always produce this roll's outcomes."),
		icon: <CircleCheck className="size-5" />,
		onSelectFn: () => onSelectFn(structuredClone(DraftDefaults.rolls.guaranteed)),
	},
	{
		id: "chance",
		label: translator.textFn("Chance"),
		description: translator.textFn("Produce this roll's outcomes with a chosen chance."),
		icon: <Dice5 className="size-5" />,
		onSelectFn: () => onSelectFn(structuredClone(DraftDefaults.rolls.chance)),
	},
];

export const RollList = ({
	initialRuleIndex,
	initialWhenIndex,
	index,
	initialRollIndex,
	initialOutcomeIndex,
	onChangeFn,
	value,
}: {
	readonly index: number;
	readonly initialRollIndex?: number;
	readonly initialOutcomeIndex?: number;
	readonly onChangeFn: (set: ProductionDraft.RollSet) => void;
	readonly initialRuleIndex?: number;
	readonly initialWhenIndex?: number;
	readonly value: ProductionDraft.RollSet;
}) => {
	const readItemLabelFn = useStudioItemOptionLabel();
	const project = useStudioProject();
	const translator = useTranslator();
	const validationIssues = useFormValidationIssues(value);
	const invalidRollFocus = useFormValidationFocus(value, "roll");
	const rollSummaries = value.roll.map((roll) =>
		readOutcomeCollectionSummaryFn({
			outcomes: roll.outcome,
			templates: project.config.templates,
			playlists: project.config.music?.playlists,
			readItemLabelFn,
			translator,
		}),
	);
	const onEditFn = (edit: editStudioCollectionFn.Edit<ProductionDraft.Roll>) =>
		onChangeFn({
			...value,
			roll: editStudioCollectionFn(value.roll, edit),
		});
	const addOptions = readRollAddOptionsFn(translator, (roll) =>
		onEditFn({
			type: "append",
			value: roll,
		}),
	);
	return (
		<>
			<StudioFormSectionDivider
				description={<Mx label="Rolls help" />}
				required
				title={translator.textFn("Rolls")}
				variant="secondary"
			/>
			<StudioCollectionSelector
				dataUi="StudioRollsCollection"
				count={value.roll.length}
				error={readRequiredStudioCollectionErrorFn(
					validationIssues,
					value.roll.length,
					1,
					translator.textFn("Add at least one roll."),
					"roll",
				)}
				initialSelectedIndex={initialRollIndex}
				key={initialRollIndex}
				itemLabelFn={(rollIndex) => {
					const roll = value.roll[rollIndex];
					const { label } = rollSummaries[rollIndex];
					return `${translator.textFn(RollTypeLabelByType[roll.type])} ${rollIndex + 1} — ${label || translator.textFn("No outcome configured.")}`;
				}}
				itemSearchTermsFn={(rollIndex) => rollSummaries[rollIndex].searchTerms}
				renderItemContentFn={(rollIndex, label) => (
					<OutcomeOption
						label={label}
						entries={rollSummaries[rollIndex].entries}
						items={project.config.itemById}
					/>
				)}
				label={`${translator.textFn("Outcome set")} ${index + 1} ${translator.textFn("rolls")}`}
				addOptions={addOptions}
				onDuplicateFn={(rollIndex) =>
					onEditFn({
						type: "duplicate",
						index: rollIndex,
						copyFn: structuredClone,
					})
				}
				onRemoveFn={(rollIndex) =>
					onEditFn({
						type: "remove",
						index: rollIndex,
					})
				}
				focusRequest={invalidRollFocus}
			>
				{(rollIndex) => (
					<RollControl
						initialRuleIndex={
							rollIndex === initialRollIndex ? initialRuleIndex : undefined
						}
						initialWhenIndex={
							rollIndex === initialRollIndex ? initialWhenIndex : undefined
						}
						value={value.roll[rollIndex]}
						initialOutcomeIndex={
							rollIndex === initialRollIndex ? initialOutcomeIndex : undefined
						}
						onChangeFn={(next) =>
							onEditFn({
								type: "replace",
								index: rollIndex,
								value: next,
							})
						}
					/>
				)}
			</StudioCollectionSelector>
		</>
	);
};
