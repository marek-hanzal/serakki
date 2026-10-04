import "../style/scroll-artwork.css";
import type { ReactNode } from "react";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { useScrollArtworkController } from "./useScrollArtworkController";

interface Props extends useScrollArtworkController.Props {
	readonly className: string;
	readonly loading?: "eager" | "lazy";
	readonly fetchPriority?: "high" | "low" | "auto";
	readonly alt?: string;
	/** A composed initial illustration still yields to the offscreen visit progression. */
	readonly initialIllustration?: ReactNode;
}

export function ScrollArtwork({
	initialSource,
	variants,
	repeatRandomly,
	mobileSizes,
	seenRef,
	offscreenRef,
	className,
	initialIllustration,
	loading = "lazy",
	fetchPriority,
	alt = "",
}: Props) {
	const artwork = useScrollArtworkController({
		initialSource,
		variants,
		repeatRandomly,
		mobileSizes,
		seenRef,
		offscreenRef,
	});
	return (
		<div
			ref={artwork.hostRef}
			className={className}
			data-ui="ScrollArtwork"
		>
			<div data-ui-layer="current">
				{artwork.artwork.source === initialSource && initialIllustration !== undefined ? (
					initialIllustration
				) : (
					<ArtworkLayer
						artwork={artwork.artwork}
						loading={loading}
						fetchPriority={fetchPriority}
						mobileSizes={mobileSizes}
						alt={alt}
					/>
				)}
			</div>
		</div>
	);
}

function ArtworkLayer({
	artwork,
	loading,
	fetchPriority,
	mobileSizes,
	alt,
}: {
	readonly artwork: useScrollArtworkController.Artwork;
	readonly loading: "eager" | "lazy";
	readonly fetchPriority?: "high" | "low" | "auto";
	readonly mobileSizes?: string;
	readonly alt: string;
}) {
	return (
		<>
			{artwork.backgroundSource !== undefined && (
				<ArtworkImage
					src={artwork.backgroundSource}
					mobileSizes={mobileSizes}
					width="1254"
					height="1254"
					alt=""
					loading={loading}
					data-ui-artwork="background"
				/>
			)}
			<ArtworkImage
				src={artwork.source}
				mobileSizes={mobileSizes}
				width="1254"
				height="1254"
				alt={alt}
				loading={loading}
				fetchPriority={fetchPriority}
				data-ui-artwork="foreground"
			/>
		</>
	);
}
