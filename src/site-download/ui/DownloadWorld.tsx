import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import "~/site-download/style/download-world.css";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { useRef } from "react";
import { useScrollArtworkController } from "~/scroll-artwork/ui/useScrollArtworkController";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { match } from "ts-pattern";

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
	const pose = match(cats.artwork.source)
		.with(initialCat, () => "paired")
		.with(finalCat, () => "shorn")
		.otherwise(() => "fighting");
	return (
		<div
			ref={cats.hostRef}
			{...readDataUiFn({
				dataUi: "DownloadWorld",
				state: {
					pose,
				},
			})}
			className="download-world"
		>
			<div
				ref={catsRef}
				className="download-world-cats"
				data-ui="DownloadCats"
			>
				<ArtworkImage
					className="download-world-cat"
					src={cats.artwork.source}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
			</div>
			{pose === "paired" && (
				<ArtworkImage
					className="download-world-cat download-world-cat-mirror"
					src={initialCat}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
			)}
			<div
				ref={offscreenRef}
				className="download-world-cat-boundary"
			/>
		</div>
	);
}
