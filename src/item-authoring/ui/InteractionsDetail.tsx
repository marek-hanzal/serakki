import { Combine } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";

import { InteractionDetail } from "~/item-authoring/ui/InteractionDetail";

/** Shows the first authored interaction interaction with access to the complete read-only collection. */
export const InteractionsDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	return (
		<div className="grid">
			{item.interactions === undefined || item.interactions.length === 0 ? (
				<StudioRootCard dataUi="StudioItemInteractionsDisabledCard">
					<DisabledCapabilityDetail
						actionLabel="Enable"
						capability="interactions"
						icon={Combine}
						itemUid={item.uid}
						title="Define how this Item applies to a target or receives an incoming Item."
					/>
				</StudioRootCard>
			) : (
				<div className="grid content-start gap-3">
					{item.interactions.slice(0, 1).map((interaction, index) => (
						<InteractionDetail
							key={interaction.uid}
							index={index}
							item={item}
							interaction={interaction}
						/>
					))}
				</div>
			)}
		</div>
	);
};
