import { Combine } from "lucide-react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";
import { InteractionDetail } from "~/item-authoring/ui/InteractionDetail";
import { InteractionOption } from "~/item-authoring/ui/InteractionOption";
import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";

/** Keeps canonical indexes for edit links while displaying only the requested direction. */
export const InteractionsCollectionDetail = ({
	direction,
	item,
	selectedIndex,
	onSelectedIndexChangeFn,
}: {
	readonly direction: InteractionSchema.Type["on"];
	readonly item: ItemSchema.Type;
	readonly selectedIndex?: number;
	readonly onSelectedIndexChangeFn: (index: number) => void;
}) => {
	const project = useStudioProject();
	const entries = (item.interactions ?? []).flatMap((interaction, index) =>
		interaction.on === direction
			? [
					{
						interaction,
						index,
					},
				]
			: [],
	);
	const label = direction === "apply" ? "Apply" : "Receive";
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="StudioItemInteractionsCollectionDetail"
		>
			{entries.length === 0 ? (
				<DisabledCapabilityDetail
					capability={direction}
					itemUid={item.uid}
					title={`No ${label} rules`}
					size="large"
					actionLabel="Add"
					icon={Combine}
				/>
			) : (
				<StudioCollectionSelector
					key={`${item.uid}:${direction}`}
					count={entries.length}
					selectedIndex={Math.max(
						0,
						entries.findIndex(({ index }) => index === selectedIndex),
					)}
					itemLabelFn={(index) =>
						`${label} ${index + 1} — ${readSelectorLabelFn({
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
						entries[index].interaction.first,
					]}
					itemRelatedSearchTermsFn={(index) =>
						readCapabilityRelatedTermsFn(
							entries[index].interaction,
							project.config,
							item,
						)
					}
					label={label}
					navigationCard
					onSelectedIndexChangeFn={(index) =>
						onSelectedIndexChangeFn(entries[index].index)
					}
				>
					{(index) => (
						<InteractionDetail
							direction={direction}
							item={item}
							index={entries[index].index}
							position={index}
							interaction={entries[index].interaction}
						/>
					)}
				</StudioCollectionSelector>
			)}
		</div>
	);
};
