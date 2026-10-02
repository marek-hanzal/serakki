import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import "../style/download-world.css";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { useRef } from "react";
import { useScrollArtworkController } from "../../scroll-artwork/ui/useScrollArtworkController";

const initialCat = readWebsiteImageSourceFn("world-british-shorthair");
const finalCat = readWebsiteImageSourceFn("world-british-shorthair-shorn");
const catVariants = [
	{
		source: readWebsiteImageSourceFn("world-fighting-british-shorthairs"),
	},
	{
		source: finalCat,
	},
];

export function DownloadWorld() {
	const catsRef = useRef<HTMLDivElement>(null);
	const offscreenRef = useRef<HTMLDivElement>(null);
	const cats = useScrollArtworkController({
		initialSource: initialCat,
		variants: catVariants,
		seenRef: catsRef,
		offscreenRef,
	});
	const paired = cats.artwork.source === initialCat;
	return (
		<div
			ref={cats.hostRef}
			data-ui="DownloadWorld"
			className="download-world"
		>
			<ArtworkImage
				className="download-world-portal"
				src={readWebsiteImageSourceFn("world-homeland-portal")}
				width="1254"
				height="1254"
				loading="lazy"
				alt="A glowing doorway to a world of your own."
			/>
			<div
				ref={catsRef}
				className="download-world-cats"
				data-ui="DownloadCats"
				data-ui-paired={paired}
				data-ui-final={cats.artwork.source === finalCat}
			>
				<ArtworkImage
					className="download-world-cat"
					src={cats.artwork.source}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				{paired && (
					<ArtworkImage
						className="download-world-cat download-world-cat-mirror"
						src={initialCat}
						width="1254"
						height="1254"
						loading="lazy"
						alt=""
					/>
				)}
			</div>
			<div
				ref={offscreenRef}
				className="download-world-cat-boundary"
			/>
			<ArtworkImage
				className="download-world-lantern"
				src={readWebsiteImageSourceFn("world-lantern")}
				width="1254"
				height="1254"
				loading="lazy"
				alt=""
			/>
		</div>
	);
}
