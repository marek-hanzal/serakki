import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { readOutcomePresentationFn } from "~/production-authoring/fn/readOutcomePresentationFn";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { readOutcomeCollectionSummaryFn } from "~/production-authoring/fn/readOutcomeCollectionSummaryFn";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { DraftDefaults } from "~/production-authoring/ui/DraftDefaults";
import { RollSetControl } from "~/production-authoring/ui/RollSetControl";
import { OutcomeOption } from "~/production-authoring/ui/OutcomeOption";
import { useStudioItemOptionLabel } from "~/authoring-form/ui/useStudioItemOptionLabel";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { readRequiredStudioCollectionErrorFn } from "~/studio-control/fn/readRequiredStudioCollectionErrorFn";
import { useTranslator } from "~/translation/ui/useTranslator";

/** Removing the last set removes the optional outcome table from its owner. */
const editOutcomeSetsFn = (
	value: ProductionDraft.OutcomeTable | undefined,
	edit: editStudioCollectionFn.Edit<ProductionDraft.RollSet>,
): ProductionDraft.OutcomeTable | undefined => {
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

interface OutcomeControlProps {
	readonly onChangeFn: (outcome: ProductionDraft.OutcomeTable | undefined) => void;
	readonly value: ProductionDraft.OutcomeTable | undefined;
}

/** Edits weighted outcome sets through their concrete RollSet domain. */
export const OutcomeControl = ({ onChangeFn, value }: OutcomeControlProps) => {
	const project = useStudioProject();
	const translator = useTranslator();
	const { outcomeSetIndex, outcomeRollIndex, outcomeIndex, ruleIndex, whenIndex } =
		useFormSession();
	const readItemLabelFn = useStudioItemOptionLabel();
	const validationIssues = useFormValidationIssues(value);
	const sets = value ?? [];
	const invalidSetFocus = useFormValidationFocus(value);
	const collections = sets.map((set) =>
		readOutcomeCollectionSummaryFn({
			outcomes: set.roll.flatMap((roll) => roll.outcome),
			templates: project.config.templates,
			playlists: project.config.music?.playlists,
			readItemLabelFn,
			translator,
		}),
	);
	const onEditFn = (edit: editStudioCollectionFn.Edit<ProductionDraft.RollSet>) =>
		onChangeFn(editOutcomeSetsFn(value, edit));
	return (
		<section className="grid gap-3">
			<StudioCollectionSelector
				dataUi="StudioOutcomeSetsCollection"
				count={sets.length}
				error={readRequiredStudioCollectionErrorFn(
					validationIssues,
					sets.length,
					1,
					translator.textFn("Add at least one outcome set."),
				)}
				initialSelectedIndex={outcomeSetIndex}
				key={outcomeSetIndex}
				itemLabelFn={(index) => {
					const label = readLeadingRollLabelFn(sets[index], collections[index].entries);
					return `${translator.textFn("Outcome set")} ${index + 1} — ${label || translator.textFn("No outcome configured.")}`;
				}}
				itemSearchTermsFn={(index) => collections[index].searchTerms}
				renderItemContentFn={(index, label) => (
					<OutcomeOption
						label={label}
						entries={collections[index].entries}
						items={project.config.itemById}
					/>
				)}
				label={translator.textFn("Outcome sets")}
				onAddFn={() =>
					onEditFn({
						type: "append",
						value: structuredClone(DraftDefaults.outcome[0]),
					})
				}
				onDuplicateFn={(index) =>
					onEditFn({
						type: "duplicate",
						index,
						copyFn: structuredClone,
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
							initialRuleIndex={index === outcomeSetIndex ? ruleIndex : undefined}
							initialWhenIndex={index === outcomeSetIndex ? whenIndex : undefined}
							index={index}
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
