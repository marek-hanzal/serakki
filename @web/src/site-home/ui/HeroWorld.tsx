import { readWebsiteImageSourceFn } from "~web/site-playground/fn/readWebsiteImageSourceFn";
import { CampArtwork } from "~web/site-home/ui/CampArtwork";
import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { ScrollArtwork } from "~web/scroll-artwork/ui/ScrollArtwork";
import { heroVariants } from "~web/site-home/constant/heroVariants";

/** Desktop owns these visit instances; mobile mounts independent illustrated visits. */
export function HeroWorld() {
	return (
		<div
			className="absolute left-[calc(50%_-_320px)] top-[25px] w-[640px] h-[640px] pointer-events-none rotate-[-8deg]"
			data-ui="HeroWorld"
		>
			<ArtworkImage
				className="hero-backdrop w-[380px] h-[380px] right-[-290px] top-[-5px] z-[-1] opacity-[0.2] rotate-[8deg] absolute object-contain pointer-events-none"
				src={readWebsiteImageSourceFn("world-vegetable-farm")}
				width="1254"
				height="1254"
				alt=""
				loading="lazy"
			/>
			<ScrollArtwork
				className="drop-shadow-[0_35px_65px_var(--color-media)] absolute pointer-events-none inset-0 w-full h-full"
				loading="eager"
				fetchPriority="high"
				initialSource={readWebsiteImageSourceFn("world-forest-portal")}
				variants={heroVariants.portal}
			/>
			<ScrollArtwork
				className="absolute pointer-events-none w-[300px] h-[300px] left-[-35px] bottom-[77px] z-[3] rotate-[2deg]"
				initialSource={readWebsiteImageSourceFn("world-base-camp")}
				initialIllustration={<CampArtwork />}
				variants={heroVariants.camp}
			/>
			<ScrollArtwork
				className="absolute pointer-events-none w-[220px] h-[220px] right-[-60px] bottom-[-5px] z-[3] rotate-[8deg]"
				initialSource={readWebsiteImageSourceFn("world-packed-tent")}
				variants={heroVariants.detail}
			/>
		</div>
	);
}
