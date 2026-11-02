import { Combine } from "lucide-react";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";

import { InteractionDetail } from "~/item-authoring/ui/InteractionDetail";

/** Shows the first saved rule for one direction, retaining its canonical edit destination. */
export const InteractionsDetail = ({
	item,
	direction,
}: {
	readonly item: ItemSchema.Type;
	readonly direction: InteractionSchema.Type["on"];
}) => {
	const index = item.interactions?.findIndex((interaction) => interaction.on === direction) ?? -1;
	const interaction = item.interactions?.[index];
	const label = direction === "apply" ? "Apply" : "Receive";
	return interaction === undefined ? (
		<StudioRootCard dataUi="StudioItemInteractionsDisabledCard">
			<DisabledCapabilityDetail
				actionLabel="Add"
				capability={direction}
				icon={Combine}
				itemUid={item.uid}
				title={`No ${label} rules`}
			/>
		</StudioRootCard>
	) : (
		<InteractionDetail
			direction={direction}
			index={index}
			position={0}
			item={item}
			interaction={interaction}
		/>
	);
};
