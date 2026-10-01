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
				src="/media/world/tree.png"
				width="1254"
				height="1254"
				alt=""
			/>
			<ScrollArtwork
				className="hero-portal"
				initialSource="/media/world/forest-portal.png"
				variants={heroVariants.portal}
			/>
			<ScrollArtwork
				className="hero-camp"
				initialSource="/media/world/lit-base-camp.png"
				variants={heroVariants.camp}
			/>
			<ScrollArtwork
				className="hero-cow"
				initialSource="/media/world/amethyst-cow.png"
				variants={heroVariants.cow}
			/>
		</div>
	);
}
