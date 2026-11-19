import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { StudioSelectorThumbnail } from "~studio/authoring-form/ui/StudioSelectorThumbnail";
import { StudioCollectionOption } from "~studio/studio-control/ui/StudioCollectionOption";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readInteractionActionSummaryFn } from "~studio/item-authoring/fn/readInteractionActionSummaryFn";

export const InteractionOption = ({
	label,
	interaction,
	items,
}: {
	readonly label: string;
	readonly interaction: ProductionDraft.Interaction;
	readonly items: ReadonlyMap<number, ItemSchema.Type>;
}) => (
	<StudioCollectionOption
		label={label}
		details={
			<span className="text-xs text-subtle">
				Dragged: {readInteractionActionSummaryFn(interaction.dragged)} · Target:{" "}
				{readInteractionActionSummaryFn(interaction.receiver)}
			</span>
		}
	>
		<StudioSelectorThumbnail
			selector={interaction.selector}
			items={items}
		/>
	</StudioCollectionOption>
);
