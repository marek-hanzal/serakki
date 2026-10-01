import "../style/scroll-artwork.css";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { useScrollArtworkController } from "./useScrollArtworkController";

interface Props extends useScrollArtworkController.Props {
	readonly className: string;
}

export function ScrollArtwork({ initialSource, variants, className }: Props) {
	const artwork = useScrollArtworkController({
		initialSource,
		variants,
	});
	return (
		<div
			ref={artwork.hostRef}
			className={className}
			data-ui="ScrollArtwork"
		>
			<div data-ui-layer="current">
				<ArtworkLayer artwork={artwork.artwork} />
			</div>
		</div>
	);
}

function ArtworkLayer({ artwork }: { readonly artwork: useScrollArtworkController.Artwork }) {
	return (
		<>
			{artwork.backgroundSource !== undefined && (
				<ArtworkImage
					src={artwork.backgroundSource}
					width="1254"
					height="1254"
					alt=""
					data-ui-artwork="background"
				/>
			)}
			<ArtworkImage
				src={artwork.source}
				width="1254"
				height="1254"
				alt=""
				data-ui-artwork="foreground"
			/>
		</>
	);
}
