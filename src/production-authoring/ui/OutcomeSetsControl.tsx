import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { readOutcomePresentationFn } from "~/production-authoring/fn/readOutcomePresentationFn";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { readOutcomeCollectionSummaryFn } from "~/production-authoring/fn/readOutcomeCollectionSummaryFn";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { DraftDefaults } from "~/production-authoring/ui/DraftDefaults";
import { RollSetControl } from "~/production-authoring/ui/RollSetControl";
import { OutcomeOption } from "~/production-authoring/ui/OutcomeOption";
import { useStudioItemOptionLabel } from "~/authoring-form/ui/useStudioItemOptionLabel";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { readRequiredStudioCollectionErrorFn } from "~/studio-control/fn/readRequiredStudioCollectionErrorFn";
import { readConstantConditionUidFn } from "~/condition/fn/readConstantConditionUidFn";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";
import { Layers } from "lucide-react";
import { useContext } from "react";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";

/** Removing the last set removes the optional outcome table from its owner. */
const editOutcomeSetsFn = (
	value: ProductionDraft.RollSet[] | undefined,
	edit: editStudioCollectionFn.Edit<ProductionDraft.RollSet>,
): ProductionDraft.RollSet[] | undefined => {
	const set = editStudioCollectionFn(value ?? [], edit);
	return set.length === 0 ? undefined : set;
};

/** Set headings preview only the first roll; search and thumbnails still cover every roll. */
const readLeadingRollLabelFn = (
	set: ProductionDraft.RollSet,
	entries: readonly readOutcomePresentationFn.Output[],
): string =>
	entries
		.slice(0, set.roll[0]?.outcome.length ?? 0)
		.map(({ label }) => label)
		.join(", ");

interface OutcomeSetsControlProps {
	readonly onChangeFn: (outcome: ProductionDraft.RollSet[] | undefined) => void;
	readonly value: ProductionDraft.RollSet[] | undefined;
}

/** Edits weighted outcome sets through their concrete RollSet domain. */
export const OutcomeSetsControl = ({ onChangeFn, value }: OutcomeSetsControlProps) => {
	const project = useStudioProject();
	const panelWorkspace = useContext(StudioFormPanelsContext);

	const {
		selfItem: ownerItem,
		definitions: { conditions },
		selection: { outcomeSetIndex, outcomeRollIndex, outcomeIndex },
	} = useLineAuthoring();
	const logic = {
		conditions,
	};
	const readItemLabelFn = useStudioItemOptionLabel();
	const validationIssues = useFormValidationIssues(value);
	const sets = value ?? [];
	const invalidSetFocus = useFormValidationFocus(value);
	const collections = sets.map((set) =>
		readOutcomeCollectionSummaryFn({
			ownerItem,
			items: project.config.itemById,
			outcomes: set.roll.flatMap((roll) => roll.outcome),
			conditions: conditions,
			spaces: project.config.spaces,
			playlists: project.config.music?.playlists,
			atmospheres: project.config.atmospheres,
			readItemLabelFn,
		}),
	);
	const onEditFn = (edit: editStudioCollectionFn.Edit<ProductionDraft.RollSet>) =>
		onChangeFn(editOutcomeSetsFn(value, edit));
	return (
		<section className="flex h-full min-h-0 flex-col gap-3">
			<StudioCollectionSelector
				dataUi="StudioOutcomeSetsCollection"
				panel={
					panelWorkspace === undefined
						? undefined
						: {
								title: "Sets",
								inline: true,
								entryTitle: "Outcome set",
								createLabel: "Create outcome set",
								initialOpen: outcomeSetIndex !== undefined,
								icon: Layers,
							}
				}
				addChoiceTitle="Create outcome set"
				count={sets.length}
				error={readRequiredStudioCollectionErrorFn(
					validationIssues,
					sets.length,
					1,
					"Add at least one outcome set.",
				)}
				initialSelectedIndex={outcomeSetIndex}
				key={outcomeSetIndex}
				itemLabelFn={(index) => {
					const label = readLeadingRollLabelFn(sets[index], collections[index].entries);
					return `Outcome set ${index + 1} — ${label || "No outcome configured."}`;
				}}
				itemSearchTermsFn={(index) => [
					...collections[index].searchTerms,
					...OutcomeConditionFields.flatMap((field) => [
						sets[index][field],
						conditions.find(({ uid }) => uid === sets[index][field])?.title ?? "",
					]),
				]}
				renderItemContentFn={(index, label) => (
					<OutcomeOption
						label={label}
						entries={collections[index].entries}
						items={project.config.itemById}
					/>
				)}
				label="Outcome sets"
				onAddFn={() =>
					onEditFn({
						type: "append",
						value: {
							...structuredClone(DraftDefaults.outcomeSet),
							enable: readConstantConditionUidFn(true, logic) ?? "",
							disable: readConstantConditionUidFn(false, logic) ?? "",
						},
					})
				}
				onDuplicateFn={(index) =>
					onEditFn({
						type: "duplicate",
						index,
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
				onRemoveFn={(index) =>
					onEditFn({
						type: "remove",
						index,
					})
				}
				focusRequest={invalidSetFocus}
			>
				{(index) => {
					const set = sets[index];
					return set === undefined ? null : (
						<RollSetControl
							key={outcomeRollIndex}
							showWeight={sets.length > 1}
							initialRollIndex={
								index === outcomeSetIndex ? outcomeRollIndex : undefined
							}
							initialOutcomeIndex={
								index === outcomeSetIndex ? outcomeIndex : undefined
							}
							value={set}
							onChangeFn={(next) =>
								onEditFn({
									type: "replace",
									index,
									value: next,
								})
							}
						/>
					);
				}}
			</StudioCollectionSelector>
		</section>
	);
};
