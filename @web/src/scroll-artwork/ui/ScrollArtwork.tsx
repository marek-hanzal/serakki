import type { ScrollArtwork as ScrollArtworkPose } from "~web/scroll-artwork/type/ScrollArtwork";
import type { ReactNode } from "react";
import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { useScrollArtworkController } from "~web/scroll-artwork/ui/useScrollArtworkController";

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
		seenRef,
		offscreenRef,
	});
	return (
		<div
			ref={artwork.hostRef}
			className={className}
			data-ui="ScrollArtwork"
		>
			<div
				className="absolute inset-0 size-full object-contain"
				data-ui-layer="current"
			>
				{artwork.artwork.source === initialSource && initialIllustration !== undefined ? (
					initialIllustration
				) : (
					<ArtworkLayer
						artwork={artwork.artwork}
						loading={loading}
						fetchPriority={fetchPriority}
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
	alt,
}: {
	readonly artwork: ScrollArtworkPose;
	readonly loading: "eager" | "lazy";
	readonly fetchPriority?: "high" | "low" | "auto";
	readonly alt: string;
}) {
	return (
		<>
			{artwork.backgroundSource !== undefined && (
				<ArtworkImage
					className="absolute inset-0 size-full object-contain"
					src={artwork.backgroundSource}
					width="1254"
					height="1254"
					alt=""
					loading={loading}
					data-ui-artwork="background"
				/>
			)}
			<ArtworkImage
				className="absolute inset-0 size-full object-contain"
				src={artwork.source}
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
