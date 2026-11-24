import { Combine } from "lucide-react";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { DisabledCapabilityDetail } from "~studio/item-authoring/ui/DisabledCapabilityDetail";
import { InteractionDetail } from "~studio/item-authoring/ui/InteractionDetail";
import { useRevealEntry } from "~studio/authoring-shell/ui/useRevealEntry";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Lists only the requested direction, keeping canonical indexes for edit links. */
export const InteractionsCollectionDetail = ({
	direction,
	item,
}: {
	readonly direction: InteractionSchema.Type["on"];
	readonly item: ItemSchema.Type;
}) => {
	const { containerRef, revealedUid } = useRevealEntry();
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
			ref={containerRef}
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
				entries.map(({ interaction, index }, position) => (
					<InteractionDetail
						key={interaction.uid}
						direction={direction}
						item={item}
						index={index}
						position={position}
						interaction={interaction}
						revealed={interaction.uid === revealedUid}
					/>
				))
			)}
		</div>
	);
};
