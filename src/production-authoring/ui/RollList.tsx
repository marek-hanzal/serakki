import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";

import { CircleCheck, Dice5 } from "lucide-react";
import { useContext } from "react";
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
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";

import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

const RollTypeLabelByType = {
	chance: "Chance",
	guaranteed: "Guaranteed",
} as const satisfies Record<ProductionDraft.Roll["type"], string>;

const readRollAddOptionsFn = (
	onSelectFn: (roll: ProductionDraft.Roll) => void,
): readonly ActionMenuOption[] => [
	{
		id: "guaranteed",
		label: "Guaranteed",
		description: "Always produce this roll's outcomes.",
		icon: <CircleCheck className="size-5" />,
		onSelectFn: () => onSelectFn(structuredClone(DraftDefaults.rolls.guaranteed)),
	},
	{
		id: "chance",
		label: "Chance",
		description: "Produce this roll's outcomes with a chosen chance.",
		icon: <Dice5 className="size-5" />,
		onSelectFn: () => onSelectFn(structuredClone(DraftDefaults.rolls.chance)),
	},
];

export const RollList = ({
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
	readonly value: ProductionDraft.RollSet;
}) => {
	const panelWorkspace = useContext(StudioFormPanelsContext);
	const readItemLabelFn = useStudioItemOptionLabel();
	const project = useStudioProject();
	const {
		selfItem: ownerItem,
		definitions: { conditions },
		selection: { outcomeIndex },
	} = useLineAuthoring();

	const validationIssues = useFormValidationIssues(value);
	const invalidRollFocus = useFormValidationFocus(value, "roll");
	const rollSummaries = value.roll.map((roll) =>
		readOutcomeCollectionSummaryFn({
			ownerItem,
			items: project.config.itemById,
			outcomes: roll.outcome,
			conditions,
			spaces: project.config.spaces,
			playlists: project.config.music?.playlists,
			atmospheres: project.config.atmospheres,
			readItemLabelFn,
		}),
	);
	const onEditFn = (edit: editStudioCollectionFn.Edit<ProductionDraft.Roll>) =>
		onChangeFn({
			...value,
			roll: editStudioCollectionFn(value.roll, edit),
		});
	const addOptions = readRollAddOptionsFn((roll) =>
		onEditFn({
			type: "append",
			value: roll,
		}),
	);
	return (
		<>
			<StudioFormSectionDivider
				description={
					<Markdown>
						{
							"Each roll is a group of results. All rolls in the chosen outcome set are checked separately.\n\n- **Guaranteed:** no chance check; its results happen if their Enable and Disable Conditions allow them.\n- **Chance:** one chance check decides whether to try all the results in that group.\n\nFor example, a Key and Map in one 20% roll appear together when that chance succeeds, unless either result is blocked by its own Conditions."
						}
					</Markdown>
				}
				required
				title="Rolls"
				variant="secondary"
			/>
			<StudioCollectionSelector
				dataUi="StudioRollsCollection"
				panel={
					panelWorkspace === undefined
						? undefined
						: {
								title: "Rolls",
								entryTitle: "Roll",
								entryTitleFn: (rollIndex) =>
									`Roll · ${RollTypeLabelByType[value.roll[rollIndex].type]}`,
								createLabel: "Create roll",
								openLabel: "View rolls",
								openAction: "open outcome set rolls",
								initialOpen: initialRollIndex !== undefined,
								icon: Dice5,
							}
				}
				count={value.roll.length}
				error={readRequiredStudioCollectionErrorFn(
					validationIssues,
					value.roll.length,
					1,
					"Add at least one roll.",
					"roll",
				)}
				initialSelectedIndex={initialRollIndex}
				itemLabelFn={(rollIndex) => {
					const roll = value.roll[rollIndex];
					const { label } = rollSummaries[rollIndex];
					return `${RollTypeLabelByType[roll.type]} ${rollIndex + 1} — ${label || "No outcome configured."}`;
				}}
				itemSearchTermsFn={(rollIndex) => rollSummaries[rollIndex].searchTerms}
				renderItemContentFn={(rollIndex, label) => (
					<OutcomeOption
						label={label}
						entries={rollSummaries[rollIndex].entries}
						items={project.config.itemById}
					/>
				)}
				label={`Outcome set ${index + 1} rolls`}
				addOptions={addOptions}
				addChoiceTitle="Add a Roll"
				onDuplicateFn={(rollIndex) =>
					onEditFn({
						type: "duplicate",
						index: rollIndex,
						copyFn: structuredClone,
					})
				}
				onMoveFn={(from, to) =>
					onEditFn({
						type: "move",
						from,
						to,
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
						key={outcomeIndex}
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
