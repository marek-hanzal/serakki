import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import { CampArtwork } from "~/site-home/ui/CampArtwork";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { ScrollArtwork } from "~/scroll-artwork/ui/ScrollArtwork";
import { heroVariants } from "~/site-home/config/homeArtwork";

/** Desktop owns these visit instances; mobile mounts independent illustrated visits. */
export function HeroWorld() {
	return (
		<div
			className="hero-world"
			data-ui="HeroWorld"
		>
			<ArtworkImage
				className="hero-backdrop"
				src={readWebsiteImageSourceFn("world-vegetable-farm")}
				width="1254"
				height="1254"
				alt=""
				loading="lazy"
			/>
			<ScrollArtwork
				className="hero-portal"
				loading="eager"
				fetchPriority="high"
				initialSource={readWebsiteImageSourceFn("world-forest-portal")}
				variants={heroVariants.portal}
			/>
			<ScrollArtwork
				className="hero-camp"
				initialSource={readWebsiteImageSourceFn("world-base-camp")}
				initialIllustration={<CampArtwork />}
				variants={heroVariants.camp}
			/>
			<ScrollArtwork
				className="hero-detail"
				initialSource={readWebsiteImageSourceFn("world-packed-tent")}
				variants={heroVariants.detail}
			/>
		</div>
	);
}
