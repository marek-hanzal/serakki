import type { StudioCollectionPanel } from "~studio/studio-control/ui/StudioCollectionPanel";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import type { ReactNode } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { readCapabilityRelatedTermsFn } from "~studio/item-authoring/fn/readCapabilityRelatedTermsFn";
import type { FormValues } from "~studio/item-authoring/type/FormValues";
import { readSelectorLabelFn } from "~studio/item-definition/fn/readSelectorLabelFn";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";
import type { useStudioCollectionSelectorController } from "~studio/studio-control/ui/useStudioCollectionSelectorController";
import { StudioSelectorThumbnail } from "~studio/authoring-form/ui/StudioSelectorThumbnail";
import { StudioCollectionOption } from "~studio/studio-control/ui/StudioCollectionOption";
import { match } from "ts-pattern";

/** Summarizes the participant's actual Outcome plan. */
const readActionSummaryFn = (action: ProductionDraft.InteractionBranch | undefined): string =>
	match(action)
		.with(undefined, () => "Not configured")
		.with(
			{
				type: "sequence",
			},
			({ outcome }) => (outcome.length === 1 ? "1 Outcome" : `${outcome.length} Outcomes`),
		)
		.with(
			{
				type: "roll",
			},
			({ roll }) => (roll.length === 1 ? "1 Roll" : `${roll.length} Rolls`),
		)
		.with(
			{
				type: "roll-set",
			},
			({ sets }) => (sets.length === 1 ? "1 Weighted set" : `${sets.length} Weighted sets`),
		)
		.exhaustive();

/** Shared option search and presentation; callers retain canonical indexes and synchronous edits. */
export const InteractionCollectionSelector = ({
	direction,
	entries,
	item,
	selectedIndex,
	panel,
	onSelectedIndexChangeFn,
	onAddFn,
	onMoveFn,
	onRemoveFn,
	focusRequest,
	children,
}: {
	readonly direction: InteractionSchema.Type["on"];
	readonly entries: readonly {
		readonly interaction: ProductionDraft.Interaction;
	}[];
	readonly item: Pick<FormValues, "conditions">;
	readonly selectedIndex: number;
	readonly panel?: StudioCollectionPanel.Content;
	readonly onSelectedIndexChangeFn: (index: number) => void;
	readonly onAddFn?: () => void | boolean | Promise<boolean>;
	readonly onMoveFn?: (from: number, to: number) => void;
	readonly onRemoveFn?: (index: number) => void;
	readonly focusRequest?: useStudioCollectionSelectorController.FocusRequest;
	readonly children: (index: number) => ReactNode;
}) => {
	const project = useStudioProject();
	const label = direction === "apply" ? "Apply" : "Receive";
	return (
		<StudioCollectionSelector
			dataUi="StudioInteractionsCollection"
			count={entries.length}
			selectedIndex={selectedIndex}
			itemLabelFn={(index) =>
				`${label} ${index + 1} — ${readSelectorLabelFn({
					groups: project.config.groups,
					selector: entries[index].interaction.selector,
					items: project.config.itemById,
				})}`
			}
			renderItemContentFn={(index, entryLabel) => (
				<StudioCollectionOption
					label={entryLabel}
					details={
						<span className="text-xs text-subtle">
							Dragged: {readActionSummaryFn(entries[index].interaction.dragged)} ·
							Target: {readActionSummaryFn(entries[index].interaction.receiver)}
						</span>
					}
				>
					<StudioSelectorThumbnail
						selector={entries[index].interaction.selector}
						items={project.config.itemById}
					/>
				</StudioCollectionOption>
			)}
			itemSearchTermsFn={(index) => [
				entries[index].interaction.uid,
			]}
			itemRelatedSearchTermsFn={(index) =>
				readCapabilityRelatedTermsFn(entries[index].interaction, project.config, item)
			}
			label={label}
			panel={panel}
			navigationCard
			onSelectedIndexChangeFn={onSelectedIndexChangeFn}
			onAddFn={onAddFn}
			onMoveFn={onMoveFn}
			onRemoveFn={onRemoveFn}
			focusRequest={focusRequest}
		>
			{children}
		</StudioCollectionSelector>
	);
};
