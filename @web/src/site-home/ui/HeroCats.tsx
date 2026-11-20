import { readWebsiteImageSourceFn } from "~web/site-artwork/fn/readWebsiteImageSourceFn";
import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { useRef } from "react";
import { useScrollArtworkController } from "~web/scroll-artwork/ui/useScrollArtworkController";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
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

export function HeroCats() {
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
				dataUi: "HeroCats",
				state: {
					pose,
				},
			})}
			className="group/download absolute left-[calc(50%_-_50cqw)] top-[-22px] h-[178px] w-[100cqw] isolate pointer-events-none aspect-auto"
		>
			<div
				ref={catsRef}
				className="absolute z-[2] left-[120px] bottom-[-50px] size-[218px] group-data-[ui-pose=fighting]/download:left-[calc(50%_+_235px)] group-data-[ui-pose=fighting]/download:bottom-[-44px] group-data-[ui-pose=fighting]/download:size-[280px] group-data-[ui-pose=shorn]/download:left-[calc(50%_-_440px)] group-data-[ui-pose=shorn]/download:bottom-[-30px] group-data-[ui-pose=shorn]/download:size-[210px]"
				data-ui="HeroCatArtwork"
			>
				<ArtworkImage
					className="absolute bottom-0 left-0 object-contain group-data-[ui-pose=paired]/download:rotate-[-6deg] drop-shadow-[0_10px_16px_color-mix(in_srgb,var(--color-accent-paper)_20%,transparent)] w-full h-full"
					src={cats.artwork.source}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
			</div>
			{pose === "paired" && (
				<ArtworkImage
					className="absolute right-[120px] bottom-[-50px] size-[218px] object-contain [transform:rotate(-6deg)] [scale:-1_1] drop-shadow-[0_10px_16px_color-mix(in_srgb,var(--color-accent-paper)_20%,transparent)]"
					src={initialCat}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
			)}
			<div
				ref={offscreenRef}
				className="absolute inset-[-72px_0_-70px]"
			/>
		</div>
	);
}
