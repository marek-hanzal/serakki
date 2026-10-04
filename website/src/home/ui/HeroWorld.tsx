import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { CampArtwork } from "./CampArtwork";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { ScrollArtwork } from "../../scroll-artwork/ui/ScrollArtwork";
import { heroVariants } from "../config/homeArtwork";

/** Both compositions share the portal's illustrated progression, not its placement. */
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
				initialSource={readWebsiteImageSourceFn("world-cow")}
				variants={heroVariants.detail}
			/>
		</div>
	);
}
