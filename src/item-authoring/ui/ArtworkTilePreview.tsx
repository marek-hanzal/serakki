import { twMerge } from "tailwind-merge";
import { useMemo } from "react";
import { ImageOff } from "lucide-react";

import type { ArtworkSchema } from "~/item-definition/schema/ArtworkSchema";
import { ArtworkEffectSchema } from "~/item-definition/schema/ArtworkEffectSchema";
import { useResourceUrl } from "~/authoring-session/ui/ResourceUrlSession";
import { ArtworkPreview } from "~/tile-rendering/ui/ArtworkPreview";

/** Compares the authored artwork canvas with its unchanged full tile bounds. */
export const ArtworkTilePreview = ({
	className,
	effect,
	resourceUids,
	scale,
}: {
	readonly className?: string;
	readonly effect?: ArtworkSchema.Type["effect"];
	readonly resourceUids: readonly [] | ArtworkSchema.Type["default"];
	readonly scale: number;
}) => {
	const backgroundUrl = useResourceUrl(resourceUids[0]);
	const foregroundUrl = useResourceUrl(resourceUids[1]);
	const canonicalEffect = useMemo(() => {
		const result = ArtworkEffectSchema.safeParse(effect);
		return result.success ? result.data : undefined;
	}, [
		effect,
	]);
	const effectUrl = useResourceUrl(canonicalEffect?.artworkUid);
	const ready =
		resourceUids.length === 0 ||
		(backgroundUrl !== undefined &&
			(resourceUids[1] === undefined || foregroundUrl !== undefined));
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
			data-ui="EditorArtworkTilePreview"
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
