import { InteractionOption } from "~/item-authoring/ui/InteractionOption";
import { Combine } from "lucide-react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { InteractionDetail } from "~/item-authoring/ui/InteractionDetail";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";
import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";

/** Shows one authored interaction selected from the complete collection. */
export const InteractionsCollectionDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	const project = useStudioProject();

	const interactions = item.interactions ?? [];
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="StudioItemInteractionsCollectionDetail"
		>
			{interactions.length === 0 ? (
				<DisabledCapabilityDetail
					capability="interactions"
					itemUid={item.uid}
					title="No Apply or Receive rules"
					summary="Define how this Item applies to a target or receives an incoming Item."
					size="large"
					actionLabel="Enable"
					icon={Combine}
				/>
			) : (
				<StudioCollectionSelector
					key={item.uid}
					count={interactions.length}
					itemLabelFn={(index) =>
						`${interactions[index].on === "apply" ? "Apply" : "Receive"} ${index + 1} — ${readSelectorLabelFn(
							{
								selector: interactions[index].selector,
								items: project.config.itemById,
							},
						)}`
					}
					renderItemContentFn={(index, label) => (
						<InteractionOption
							label={label}
							interaction={interactions[index]}
							items={project.config.itemById}
						/>
					)}
					itemSearchTermsFn={(index) => [
						interactions[index].on,
						interactions[index].first,
					]}
					itemRelatedSearchTermsFn={(index) =>
						readCapabilityRelatedTermsFn(interactions[index], project.config, item)
					}
					label="Apply / Receive"
					navigationCard
				>
					{(index) => (
						<InteractionDetail
							item={item}
							index={index}
							interaction={interactions[index]}
						/>
					)}
				</StudioCollectionSelector>
			)}
		</div>
	);
};
