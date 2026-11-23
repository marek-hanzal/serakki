import { MaterialDetailReference } from "~studio/material-authoring/ui/MaterialDetailReference";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Fact } from "~studio/studio-control/ui/Fact";
import { ArtworkTilePreview } from "~studio/item-authoring/ui/ArtworkTilePreview";

/** Presents the assigned Material and tile scale. */
export const ArtworkDetail = ({ item }: { readonly item: ItemSchema.Type }) => (
	<div
		className="grid h-full min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] justify-items-center gap-5"
		data-ui="StudioArtworkDetail"
	>
		<div
			className="grid min-h-0 w-full min-w-0 max-w-[80dvh] place-items-center gap-4 [container-type:size]"
			data-ui="StudioSavedArtworkPreviews"
		>
			<ArtworkTilePreview
				className="aspect-square size-[min(100cqh,100cqw)] rounded-2xl border-2 border-accent"
				materialUid={item.artwork.materialUid}
				scale={item.artwork.scale}
				lighting={item.lighting}
			/>
		</div>
		<dl
			className="order-first grid w-full min-w-0 max-w-[80dvh] grid-cols-2 gap-5 text-left"
			data-ui="StudioArtworkFacts"
		>
			<div className="grid min-w-0 content-start gap-4">
				<Fact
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
				<Fact
					label="Scale"
					value={item.artwork.scale}
				/>
			</div>
		</dl>
	</div>
);
