import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import type { useScrollArtworkController } from "~web/scroll-artwork/ui/useScrollArtworkController";

/** Mobile owns its layered image frame; the controller instance remains with each scene. */
export function MobileVisitArtwork({
	hostRef,
	artwork,
	className,
	loading = "lazy",
	fetchPriority,
}: useScrollArtworkController.Output & {
	readonly className: string;
	readonly loading?: "eager" | "lazy";
	readonly fetchPriority?: "high";
}) {
	return (
		<div
			ref={hostRef}
			className={`absolute ${className}`}
			data-ui="MobileVisitArtwork"
		>
			{artwork.backgroundSource !== undefined && (
				<ArtworkImage
					src={artwork.backgroundSource}
					className="absolute inset-0 object-contain w-full h-full"
					data-ui-artwork="background"
					width="640"
					height="640"
					loading={loading}
					alt=""
				/>
			)}
			<ArtworkImage
				src={artwork.source}
				className="absolute inset-0 object-contain w-full h-full"
				data-ui-artwork="foreground"
				width="640"
				height="640"
				loading={loading}
				fetchPriority={fetchPriority}
				alt=""
			/>
		</div>
	);
}
