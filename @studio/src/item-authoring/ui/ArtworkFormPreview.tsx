import { ArtworkTilePreview } from "~studio/item-authoring/ui/ArtworkTilePreview";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";

/** The right pane previews the same unsaved Material, Scale and Lighting edited by this Item. */
export const ArtworkFormPreview = () => {
	const { form } = useFormSession();
	return (
		<div
			className="grid h-full min-h-0 min-w-0 place-items-center [container-type:size]"
			data-ui="StudioArtworkPreviewArea"
		>
			<form.Subscribe
				selector={(state) =>
					[
						state.values.artwork,
						state.values.lighting,
					] as const
				}
			>
				{([artwork, lighting]) => (
					<ArtworkTilePreview
						className="aspect-square size-[min(80cqh,90cqw)] rounded-2xl border-2 border-accent"
						materialUid={artwork.materialUid}
						scale={artwork.scale}
						lighting={lighting}
					/>
				)}
			</form.Subscribe>
		</div>
	);
};
