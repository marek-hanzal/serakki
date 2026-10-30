import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { twMerge } from "tailwind-merge";
import { useMemo } from "react";
import { ImageOff } from "lucide-react";

import type { ArtworkSchema } from "~/item-definition/schema/ArtworkSchema";
import type { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
import { useResourceUrl } from "~/authoring-session/ui/useResourceUrl";
import { ArtworkPreview } from "~/tile-rendering/ui/ArtworkPreview";

/** Keeps the definition and every assigned map bound to one complete resource revision. */
const usePreviewMaterial = (
	definition: MaterialSchema.Type | undefined,
): ArtworkMaterial | undefined => {
	const albedo = useResourceUrl(definition?.artworkUid);
	const normal = useResourceUrl(definition?.normal?.artworkUid);
	const roughness = useResourceUrl(definition?.roughness?.artworkUid);
	const metallic = useResourceUrl(definition?.metallic?.artworkUid);
	const specular = useResourceUrl(definition?.specular?.artworkUid);
	const emissive = useResourceUrl(definition?.emissive?.artworkUid);
	return useMemo(() => {
		if (definition === undefined || albedo === undefined) return undefined;
		const complete = [
			[
				definition.normal?.artworkUid,
				normal,
			],
			[
				definition.roughness?.artworkUid,
				roughness,
			],
			[
				definition.metallic?.artworkUid,
				metallic,
			],
			[
				definition.specular?.artworkUid,
				specular,
			],
			[
				definition.emissive?.artworkUid,
				emissive,
			],
		].every(([uid, url]) => uid === undefined || url !== undefined);
		return complete
			? {
					definition,
					albedo,
					normal,
					roughness,
					metallic,
					specular,
					emissive,
				}
			: undefined;
	}, [
		definition,
		albedo,
		normal,
		roughness,
		metallic,
		specular,
		emissive,
	]);
};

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
