import type { StudioCollectionPanel } from "~studio/studio-control/ui/StudioCollectionPanel";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import type { ReactNode } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { readCapabilityRelatedTermsFn } from "~studio/item-authoring/fn/readCapabilityRelatedTermsFn";
import type { FormValues } from "~studio/item-authoring/type/FormValues";
import { InteractionOption } from "~studio/item-authoring/ui/InteractionOption";
import { readSelectorLabelFn } from "~studio/item-definition/fn/readSelectorLabelFn";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";
import type { useStudioCollectionSelectorController } from "~studio/studio-control/ui/useStudioCollectionSelectorController";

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
				<InteractionOption
					label={entryLabel}
					interaction={entries[index].interaction}
					items={project.config.itemById}
				/>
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
