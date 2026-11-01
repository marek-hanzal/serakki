import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { DoorOpen } from "lucide-react";
import { match } from "ts-pattern";
import { StudioSelectorThumbnail } from "~/authoring-form/ui/StudioSelectorThumbnail";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
export const MergeOption = ({
	label,
	merge,
	items,
}: {
	readonly label: string;
	readonly merge: ProductionDraft.Merge;
	readonly items: ReadonlyMap<string, ItemSchema.Type>;
}) => (
	<StudioCollectionOption
		label={label}
		details={
			<span className="text-xs text-subtle">
				Dragged: {merge.dragged?.length ?? 0} Lines · Target: {merge.receiver?.length ?? 0}{" "}
				Lines · {merge.first === "dragged" ? "Dragged first" : "Target first"}
			</span>
		}
	>
		{match(merge)
			.with(
				{
					on: "received",
				},
				() => <DoorOpen className="size-9 text-accent" />,
			)
			.with(
				{
					on: "dragged",
				},
				({ target }) => (
					<StudioSelectorThumbnail
						selector={target}
						items={items}
					/>
				),
			)
			.exhaustive()}
	</StudioCollectionOption>
);
