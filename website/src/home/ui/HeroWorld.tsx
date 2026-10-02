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
				className="hero-tree"
				src="/media/world/tree.webp"
				width="1254"
				height="1254"
				alt=""
			/>
			<ScrollArtwork
				className="hero-portal"
				loading="eager"
				fetchPriority="high"
				initialSource="/media/world/forest-portal.webp"
				variants={heroVariants.portal}
			/>
			<ScrollArtwork
				className="hero-camp"
				initialSource="/media/world/base-camp.webp"
				initialIllustration={<CampArtwork />}
				variants={heroVariants.camp}
			/>
			<ScrollArtwork
				className="hero-cow"
				initialSource="/media/world/amethyst-cow.webp"
				variants={heroVariants.cow}
			/>
		</div>
	);
}
