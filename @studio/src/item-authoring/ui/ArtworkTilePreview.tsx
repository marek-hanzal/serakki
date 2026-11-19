import type { z } from "zod";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { twMerge } from "tailwind-merge";
import { ImageOff } from "lucide-react";

import type { ArtworkSchema } from "~/item-definition/schema/ArtworkSchema";
import type { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
import { usePreviewMaterial } from "~studio/material-authoring/ui/usePreviewMaterial";
import { ArtworkPreview } from "~studio/tile-rendering/ui/ArtworkPreview";

/** Compares the authored Material with its full tile bounds. */
export const ArtworkTilePreview = ({
	className,
	materialUid,
	scale,
	lighting,
}: {
	readonly className?: string;
	readonly scale: number;
	readonly lighting?: ItemLightingSchema.Type;
	readonly materialUid: z.infer<typeof ArtworkSchema>["materialUid"];
}) => {
	const { config } = useStudioProject();
	const { material } = usePreviewMaterial(
		readArtworkMaterialFn({
			materials: config.materials,
			uid: materialUid,
		}),
	);
	return (
		<div
			className={twMerge(
				"grid size-54 shrink-0 place-items-center overflow-hidden rounded-xl border border-control-border bg-canvas/70",
				className,
			)}
			data-ui="StudioArtworkTilePreview"
		>
			{material !== undefined ? (
				<ArtworkPreview
					material={material}
					className="size-full"
					scale={scale}
					lighting={lighting}
				/>
			) : (
				<ImageOff className="size-12 text-subtle" />
			)}
		</div>
	);
};
