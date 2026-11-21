import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import type { readOutcomePresentationFn } from "~studio/production-authoring/fn/readOutcomePresentationFn";
import { editStudioCollectionFn } from "~studio/studio-control/fn/editStudioCollectionFn";
import { readOutcomeCollectionSummaryFn } from "~studio/production-authoring/fn/readOutcomeCollectionSummaryFn";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";
import { DraftDefaults } from "~studio/production-authoring/ui/DraftDefaults";
import { OutcomeSetControl } from "~studio/production-authoring/ui/OutcomeSetControl";
import { OutcomeOption } from "~studio/production-authoring/ui/OutcomeOption";
import { useStudioItemOptionLabel } from "~studio/authoring-form/ui/useStudioItemOptionLabel";
import { useFormValidationFocus } from "~studio/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { readRequiredStudioCollectionErrorFn } from "~studio/studio-control/fn/readRequiredStudioCollectionErrorFn";
import { Dice5, Layers, Sparkles } from "lucide-react";
import { useContext } from "react";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import { readOutcomeRollsFn } from "~studio/outcome/fn/readOutcomeRollsFn";
import { match } from "ts-pattern";

/** Removing the last set removes the optional outcome table from its owner. */
const editOutcomeSetsFn = (
	value: ProductionDraft.OutcomeSet[] | undefined,
	edit: editStudioCollectionFn.Edit<ProductionDraft.OutcomeSet>,
): ProductionDraft.OutcomeSet[] | undefined => {
	const set = editStudioCollectionFn(value ?? [], edit);
	return set.length === 0 ? undefined : set;
};

/** Headings preview direct results or the first roll; search and thumbnails cover every result. */
const readLeadingOutcomeLabelFn = (
	set: ProductionDraft.OutcomeSet,
	entries: readonly readOutcomePresentationFn.Output[],
): string =>
	entries
		.slice(0, readOutcomeRollsFn(set)[0]?.outcome.length ?? 0)
		.map(({ label }) => label)
		.join(", ");

interface OutcomeSetsControlProps {
	readonly onChangeFn: (outcome: ProductionDraft.OutcomeSet[] | undefined) => void;
	readonly value: ProductionDraft.OutcomeSet[] | undefined;
}

/** Each weighted alternative authors either direct Outcomes or chance Rolls. */
export const OutcomeSetsControl = ({ onChangeFn, value }: OutcomeSetsControlProps) => {
	const project = useStudioProject();
	const panelWorkspace = useContext(StudioFormPanelsContext);

	const {
		selfItem: ownerItem,
		definitions: { conditions },
		selection: { outcomeSetIndex, outcomeRollIndex, outcomeIndex },
	} = useLineAuthoring();
	const readItemLabelFn = useStudioItemOptionLabel();
	const validationIssues = useFormValidationIssues(value);
	const sets = value ?? [];
	const invalidSetFocus = useFormValidationFocus(value);
	const collections = sets.map((set) =>
		readOutcomeCollectionSummaryFn({
			ownerItem,
			items: project.config.itemById,
			outcomes: readOutcomeRollsFn(set).flatMap((roll) => roll.outcome),
			conditions: conditions,
			spaces: project.config.spaces,
			playlists: project.config.music?.playlists,
			atmospheres: project.config.atmospheres,
			counters: project.config.counters,
			groups: project.config.groups,
			readItemLabelFn,
		}),
	);
	const onEditFn = (edit: editStudioCollectionFn.Edit<ProductionDraft.OutcomeSet>) =>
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
					const label = readLeadingOutcomeLabelFn(
						sets[index],
						collections[index].entries,
					);
					const form = match(sets[index].type)
						.with("sequence", () => "Direct")
						.with("roll", () => "Rolls")
						.exhaustive();
					return `Outcome set ${index + 1} · ${form} — ${label || "No outcome configured."}`;
				}}
				itemSearchTermsFn={(index) => [
					...collections[index].searchTerms,
					sets[index].available ?? "",
					conditions.find(({ uid }) => uid === sets[index].available)?.title ?? "",
				]}
				renderItemContentFn={(index, label) => (
					<OutcomeOption
						label={label}
						entries={collections[index].entries}
						items={project.config.itemById}
					/>
				)}
				label="Outcome sets"
				addOptions={[
					{
						id: "sequence",
						label: "Direct outcomes",
						description: "Apply this alternative's outcomes in order.",
						icon: <Sparkles />,
						onSelectFn: () =>
							onEditFn({
								type: "append",
								value: {
									...structuredClone(DraftDefaults.outcomeSet),
								},
							}),
					},
					{
						id: "roll",
						label: "Rolls",
						description: "Check each roll after this alternative is selected.",
						icon: <Dice5 />,
						onSelectFn: () =>
							onEditFn({
								type: "append",
								value: {
									type: "roll",
									weight: 1,
									roll: [],
								},
							}),
					},
				]}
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
						<OutcomeSetControl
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
