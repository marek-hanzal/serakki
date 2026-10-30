import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { twMerge } from "tailwind-merge";
import { useMemo } from "react";
import { ImageOff } from "lucide-react";

import type { ArtworkSchema } from "~/item-definition/schema/ArtworkSchema";
import type { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
import { usePreviewMaterial } from "~/material-authoring/ui/usePreviewMaterial";
import { ArtworkPreview } from "~/tile-rendering/ui/ArtworkPreview";

/** Compares the authored material composition with its unchanged full tile bounds. */
export const ArtworkTilePreview = ({
	className,
	materialUids,
	scale,
	lighting,
}: {
	readonly className?: string;
	readonly scale: number;
	readonly lighting?: ItemLightingSchema.Type;
	readonly materialUids: readonly [] | ArtworkSchema.Type["default"];
}) => {
	const { config } = useStudioProject();
	const background = usePreviewMaterial(
		materialUids[0] === undefined
			? undefined
			: readArtworkMaterialFn({
					materials: config.materials,
					uid: materialUids[0],
				}),
	);
	const foreground = usePreviewMaterial(
		materialUids[1] === undefined
			? undefined
			: readArtworkMaterialFn({
					materials: config.materials,
					uid: materialUids[1],
				}),
	);
	const materials = useMemo(
		() =>
			[
				background,
				foreground,
			].filter((material) => material !== undefined),
		[
			background,
			foreground,
		],
	);
	const ready = materials.length === materialUids.length;
	return (
		<div
			className={twMerge(
				"grid size-54 shrink-0 place-items-center overflow-hidden rounded-xl border border-control-border bg-canvas/70",
				className,
			)}
			data-ui="StudioArtworkTilePreview"
		>
			{ready ? (
				<ArtworkPreview
					materials={materials}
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
