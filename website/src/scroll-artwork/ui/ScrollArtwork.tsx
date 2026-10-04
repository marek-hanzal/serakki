import "../style/scroll-artwork.css";
import type { ReactNode } from "react";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { useScrollArtworkController } from "./useScrollArtworkController";

interface Props extends useScrollArtworkController.Props {
	readonly className: string;
	readonly loading?: "eager" | "lazy";
	readonly fetchPriority?: "high" | "low" | "auto";
	/** A composed initial illustration still yields to the offscreen visit progression. */
	readonly initialIllustration?: ReactNode;
}

export function ScrollArtwork({
	initialSource,
	variants,
	repeatRandomly,
	seenRef,
	offscreenRef,
	className,
	initialIllustration,
	loading = "lazy",
	fetchPriority,
}: Props) {
	const artwork = useScrollArtworkController({
		initialSource,
		variants,
		repeatRandomly,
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
}: {
	readonly artwork: useScrollArtworkController.Artwork;
	readonly loading: "eager" | "lazy";
	readonly fetchPriority?: "high" | "low" | "auto";
}) {
	return (
		<>
			{artwork.backgroundSource !== undefined && (
				<ArtworkImage
					src={artwork.backgroundSource}
					width="1254"
					height="1254"
					alt=""
					loading={loading}
					data-ui-artwork="background"
				/>
			)}
			<ArtworkImage
				src={artwork.source}
				width="1254"
				height="1254"
				alt=""
				loading={loading}
				fetchPriority={fetchPriority}
				data-ui-artwork="foreground"
			/>
		</>
	);
}
