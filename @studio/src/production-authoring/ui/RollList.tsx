import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { Markdown } from "~studio/ui/ui/Markdown";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { editStudioCollectionFn } from "~studio/studio-control/fn/editStudioCollectionFn";

import { Dice5 } from "lucide-react";
import { useContext } from "react";
import { useStudioItemOptionLabel } from "~studio/authoring-form/ui/useStudioItemOptionLabel";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readRequiredStudioCollectionErrorFn } from "~studio/studio-control/fn/readRequiredStudioCollectionErrorFn";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { useFormValidationFocus } from "~studio/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { readOutcomeCollectionSummaryFn } from "~studio/production-authoring/fn/readOutcomeCollectionSummaryFn";
import { DraftDefaults } from "~studio/production-authoring/ui/DraftDefaults";
import { OutcomeOption } from "~studio/production-authoring/ui/OutcomeOption";
import { RollControl } from "~studio/production-authoring/ui/RollControl";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";

export const RollList = ({
	inline,
	initialRollIndex,
	initialOutcomeIndex,
	onChangeFn,
	value,
}: {
	readonly inline?: boolean;
	readonly initialRollIndex?: number;
	readonly initialOutcomeIndex?: number;
	readonly onChangeFn: (rolls: ProductionDraft.Roll[]) => void;
	readonly value: ProductionDraft.Roll[];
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
	const invalidRollFocus = useFormValidationFocus(value);
	const rollSummaries = value.map((roll) =>
		readOutcomeCollectionSummaryFn({
			ownerItem,
			items: project.config.itemById,
			outcomes: roll.outcome,
			conditions,
			spaces: project.config.spaces,
			playlists: project.config.music?.playlists,
			atmospheres: project.config.atmospheres,
			counters: project.config.counters,
			groups: project.config.groups,
			readItemLabelFn,
		}),
	);
	const onEditFn = (edit: editStudioCollectionFn.Edit<ProductionDraft.Roll>) =>
		onChangeFn(editStudioCollectionFn(value, edit));
	return (
		<>
			<StudioFormSectionDivider
				description={
					<Markdown>
						{
							"Each roll is a group of results that share one chance check. **100%** always passes; lower values make the group less likely. All rolls are checked separately.\n\nFor example, a Key and Map in one 20% roll appear together when that chance succeeds, unless either result is blocked by its own Conditions."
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
								createLabel: "Create roll",
								...(inline
									? {
											inline: true as const,
										}
									: {
											openLabel: "View rolls",
											openAction: "open outcome set rolls",
										}),
								initialOpen: initialRollIndex !== undefined,
								icon: Dice5,
							}
				}
				count={value.length}
				error={readRequiredStudioCollectionErrorFn(
					validationIssues,
					value.length,
					1,
					"Add at least one roll.",
				)}
				initialSelectedIndex={initialRollIndex}
				itemLabelFn={(rollIndex) => {
					const roll = value[rollIndex];
					const { label } = rollSummaries[rollIndex];
					return `Roll ${rollIndex + 1} · ${Number((roll.chance * 100).toFixed(6))}% — ${label || "No outcome configured."}`;
				}}
				itemSearchTermsFn={(rollIndex) => rollSummaries[rollIndex].searchTerms}
				renderItemContentFn={(rollIndex, label) => (
					<OutcomeOption
						label={label}
						entries={rollSummaries[rollIndex].entries}
						items={project.config.itemById}
					/>
				)}
				label="Rolls"
				onAddFn={() =>
					onEditFn({
						type: "append",
						value: structuredClone(DraftDefaults.roll),
					})
				}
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
						value={value[rollIndex]}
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
