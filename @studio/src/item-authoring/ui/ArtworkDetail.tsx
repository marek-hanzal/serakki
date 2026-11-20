import { MaterialDetailReference } from "~studio/material-authoring/ui/MaterialDetailReference";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { DetailFact } from "~studio/item-authoring/ui/DetailFact";
import { ArtworkTilePreview } from "~studio/item-authoring/ui/ArtworkTilePreview";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

/** Presents the assigned Material and tile scale. */
export const ArtworkDetail = ({
	item,
	layout = "summary",
}: {
	readonly item: ItemSchema.Type;
	readonly layout?: "summary" | "detail";
}) => (
	<div
		className="group/artwork grid min-h-0 min-w-0 gap-5 data-[ui-layout=detail]:h-full data-[ui-layout=detail]:grid-rows-[auto_minmax(0,1fr)] data-[ui-layout=detail]:justify-items-center"
		{...readDataUiFn({
			dataUi: "StudioArtworkDetail",
			state: {
				layout,
			},
		})}
	>
		<div
			className="grid min-h-0 w-full min-w-0 gap-4 group-data-[ui-layout=detail]/artwork:max-w-[80dvh] group-data-[ui-layout=detail]/artwork:place-items-center group-data-[ui-layout=detail]/artwork:[container-type:size]"
			data-ui="StudioSavedArtworkPreviews"
		>
			<ArtworkTilePreview
				className="aspect-square size-auto w-full group-data-[ui-layout=detail]/artwork:size-[min(100cqh,100cqw)] group-data-[ui-layout=detail]/artwork:rounded-2xl group-data-[ui-layout=detail]/artwork:border-2 group-data-[ui-layout=detail]/artwork:border-accent"
				materialUid={item.artwork.materialUid}
				scale={item.artwork.scale}
				lighting={item.lighting}
			/>
		</div>
		<dl
			className="grid w-full min-w-0 grid-cols-2 gap-5 text-left group-data-[ui-layout=detail]/artwork:order-first group-data-[ui-layout=detail]/artwork:max-w-[80dvh]"
			data-ui="StudioArtworkFacts"
		>
			<div className="grid min-w-0 content-start gap-4">
				<DetailFact
					label="Material"
					value={
						<MaterialDetailReference
							className="font-mono text-sm"
							materialUid={item.artwork.materialUid}
						/>
					}
				/>
			</div>
			<div className="grid min-w-0 content-start gap-4">
				<DetailFact
					label="Scale"
					value={item.artwork.scale}
				/>
			</div>
		</dl>
	</div>
);
