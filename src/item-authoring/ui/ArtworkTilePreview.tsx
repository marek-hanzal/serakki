import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { twMerge } from "tailwind-merge";
import { useMemo } from "react";
import { ImageOff } from "lucide-react";

import type { ArtworkSchema } from "~/item-definition/schema/ArtworkSchema";
import { ArtworkEffectSchema } from "~/item-definition/schema/ArtworkEffectSchema";
import { useResourceUrl } from "~/authoring-session/ui/useResourceUrl";
import { ArtworkPreview } from "~/tile-rendering/ui/ArtworkPreview";

/** Compares the authored artwork canvas with its unchanged full tile bounds. */
export const ArtworkTilePreview = ({
	className,
	effect,
	materialUids,
	scale,
}: {
	readonly className?: string;
	readonly effect?: ArtworkSchema.Type["effect"];
	readonly scale: number;
	readonly materialUids: readonly [] | ArtworkSchema.Type["default"];
}) => {
	const { config } = useStudioProject();
	const backgroundMaterial =
		materialUids[0] === undefined
			? undefined
			: readArtworkMaterialFn({
					materials: config.materials,
					uid: materialUids[0],
				});
	const foregroundMaterial =
		materialUids[1] === undefined
			? undefined
			: readArtworkMaterialFn({
					materials: config.materials,
					uid: materialUids[1],
				});
	const backgroundUrl = useResourceUrl(backgroundMaterial?.artworkUid);
	const foregroundUrl = useResourceUrl(foregroundMaterial?.artworkUid);
	const canonicalEffect = useMemo(() => {
		const result = ArtworkEffectSchema.safeParse(effect);
		return result.success ? result.data : undefined;
	}, [
		effect,
	]);
	const effectUrl = useResourceUrl(canonicalEffect?.artworkUid);
	const ready =
		materialUids.length === 0 ||
		(backgroundUrl !== undefined &&
			(materialUids[1] === undefined || foregroundUrl !== undefined));
	const artworkUrls = useMemo(
		() =>
			[
				backgroundUrl,
				foregroundUrl,
			].filter((url) => url !== undefined),
		[
			backgroundUrl,
			foregroundUrl,
		],
	);
	const previewEffect = useMemo(
		() =>
			canonicalEffect === undefined || effectUrl === undefined
				? undefined
				: {
						...canonicalEffect,
						sourceUrl: effectUrl,
					},
		[
			canonicalEffect,
			effectUrl,
		],
	);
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
					artworkUrls={artworkUrls}
					className="size-full"
					effect={previewEffect}
					scale={scale}
				/>
			) : (
				<ImageOff className="size-12 text-subtle" />
			)}
		</div>
	);
};
