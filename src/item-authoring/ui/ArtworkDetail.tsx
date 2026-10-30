import { MaterialDetailReference } from "~/material-authoring/ui/MaterialDetailReference";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { ArtworkTilePreview } from "~/item-authoring/ui/ArtworkTilePreview";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

/** Presents material layers in authored composition order. */
export const ArtworkDetail = ({
	item,
	layout = "summary",
}: {
	readonly item: ItemSchema.Type;
	readonly layout?: "summary" | "detail";
}) => (
	<div
		className="group/artwork flex min-w-0 flex-wrap items-start gap-5 data-[ui-layout=detail]:flex-col data-[ui-layout=detail]:items-center"
		{...readDataUiFn({
			dataUi: "StudioArtworkDetail",
			state: {
				layout,
			},
		})}
	>
		<div
			className="grid min-w-0 gap-4 group-data-[ui-layout=detail]/artwork:w-full group-data-[ui-layout=detail]/artwork:max-w-[80dvh]"
			data-ui="StudioSavedArtworkPreviews"
		>
			<ArtworkTilePreview
				className="group-data-[ui-layout=detail]/artwork:aspect-square group-data-[ui-layout=detail]/artwork:size-auto group-data-[ui-layout=detail]/artwork:w-full group-data-[ui-layout=detail]/artwork:rounded-2xl group-data-[ui-layout=detail]/artwork:border-2 group-data-[ui-layout=detail]/artwork:border-accent"
				materialUids={item.artwork.default}
				scale={item.artwork.scale}
				lighting={item.lighting}
			/>
		</div>
		<dl
			className="grid min-w-0 flex-1 grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-5 text-left group-data-[ui-layout=detail]/artwork:order-first group-data-[ui-layout=detail]/artwork:w-full group-data-[ui-layout=detail]/artwork:max-w-[80dvh]"
			data-ui="StudioArtworkFacts"
		>
			<div className="grid min-w-0 content-start gap-4">
				{item.artwork.default.map((materialUid, index) => (
					<DetailFact
						key={materialUid}
						label={index === 0 ? "Base material" : "Overlay material"}
						value={
							<MaterialDetailReference
								className="font-mono text-sm"
								materialUid={materialUid}
							/>
						}
					/>
				))}
			</div>
			<div className="grid min-w-0 content-start gap-4">
				<DetailFact
					label="Base tile scale"
					value={item.artwork.scale}
				/>
			</div>
		</dl>
	</div>
);
