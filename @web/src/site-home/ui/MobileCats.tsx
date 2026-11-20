import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~web/site-artwork/fn/readWebsiteImageSourceFn";
import { useScrollArtworkController } from "~web/scroll-artwork/ui/useScrollArtworkController";
import { useRef } from "react";
import { match } from "ts-pattern";

const mobileCatSource = readWebsiteImageSourceFn("world-british-shorthair");
const mobileShornCatSource = readWebsiteImageSourceFn("world-british-shorthair-shorn");
const mobileCatVariants = [
	{
		source: readWebsiteImageSourceFn("world-fighting-british-shorthairs"),
	},
	{
		source: mobileShornCatSource,
	},
];

export function MobileCats() {
	const seenRef = useRef<HTMLDivElement>(null);
	const offscreenRef = useRef<HTMLDivElement>(null);
	const cats = useScrollArtworkController({
		initialSource: mobileCatSource,
		variants: mobileCatVariants,
		seenRef,
		offscreenRef,
	});
	const pose = match(cats.artwork.source)
		.with(mobileCatSource, () => "paired")
		.with(mobileShornCatSource, () => "shorn")
		.otherwise(() => "fighting");
	return (
		<div
			ref={cats.hostRef}
			className="mobile-why relative w-[min(100%,_520px)] h-[145px] grid place-items-center m-auto"
			data-ui="MobileCats"
			data-ui-cat-pose={pose}
		>
			<div
				ref={seenRef}
				className="mobile-cat-main drop-shadow-[0_8px_12px_color-mix(in_srgb,var(--color-ink)_31.373%,transparent)] absolute w-[27%] bottom-[-4px] z-[1] left-[-3%] aspect-square"
			>
				<ArtworkImage
					src={cats.artwork.source}
					width="640"
					height="640"
					loading="lazy"
					alt=""
					className="object-contain w-full h-full"
				/>
			</div>
			<h2 className="leading-[1.08] text-balance text-[clamp(52px,_15vw,_72px)] rotate-[-5deg] mt-[-24px] text-shadow-[2px_3px_0_var(--color-paper)]">
				<em className="block">
					<span data-nosnippet="">…why?</span>
				</em>
			</h2>
			{pose === "paired" && (
				<ArtworkImage
					className="mobile-cat-right drop-shadow-[0_8px_12px_color-mix(in_srgb,var(--color-ink)_31.373%,transparent)] absolute w-[27%] bottom-[-4px] z-[1] right-[-3%] aspect-square h-auto"
					src={mobileCatSource}
					width="640"
					height="640"
					loading="lazy"
					alt=""
				/>
			)}
			<div
				ref={offscreenRef}
				className="absolute inset-[-32px_-4%_-5px] pointer-events-none"
			/>
		</div>
	);
}
