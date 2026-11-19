import { Combine } from "lucide-react";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { DisabledCapabilityDetail } from "~studio/item-authoring/ui/DisabledCapabilityDetail";
import { InteractionDetail } from "~studio/item-authoring/ui/InteractionDetail";
import { InteractionCollectionSelector } from "~studio/item-authoring/ui/InteractionCollectionSelector";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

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
				<InteractionCollectionSelector
					key={`${item.uid}:${direction}`}
					direction={direction}
					entries={entries}
					item={item}
					selectedIndex={Math.max(
						0,
						entries.findIndex(({ index }) => index === selectedIndex),
					)}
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
				</InteractionCollectionSelector>
			)}
		</div>
	);
};
