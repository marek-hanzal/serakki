import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { StudioSelectorThumbnail } from "~/authoring-form/ui/StudioSelectorThumbnail";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
export const InteractionOption = ({
	label,
	interaction,
	items,
}: {
	readonly label: string;
	readonly interaction: ProductionDraft.Interaction;
	readonly items: ReadonlyMap<string, ItemSchema.Type>;
}) => (
	<StudioCollectionOption
		label={label}
		details={
			<span className="text-xs text-subtle">
				Dragged: {interaction.dragged?.length ?? 0} Lines · Target:{" "}
				{interaction.receiver?.length ?? 0} Lines ·{" "}
				{interaction.first === "dragged" ? "Dragged first" : "Target first"}
			</span>
		}
	>
		<StudioSelectorThumbnail
			selector={interaction.selector}
			items={items}
		/>
	</StudioCollectionOption>
);
