import "../style/download-world.css";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";

export function DownloadWorld() {
	return (
		<div
			data-ui="DownloadWorld"
			className="download-world"
		>
			<ArtworkImage
				className="download-world-portal"
				src="/media/world/homeland-portal.png"
				width="1254"
				height="1254"
				loading="lazy"
				alt="A glowing doorway to a world of your own."
			/>
			<ArtworkImage
				className="download-world-beagle"
				src="/media/world/beagle.png"
				width="1254"
				height="1254"
				loading="lazy"
				alt=""
			/>
			<ArtworkImage
				className="download-world-lantern"
				src="/media/world/lantern.png"
				width="1254"
				height="1254"
				loading="lazy"
				alt=""
			/>
		</div>
	);
}
