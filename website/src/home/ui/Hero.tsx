import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { ScrollArtwork } from "../../scroll-artwork/ui/ScrollArtwork";

const heroVariants = {
	portal: [
		{
			source: "/media/world/mining-portal.png",
		},
	],
	camp: [
		{
			source: "/media/world/gem-mine.png",
		},
	],
	cow: [
		{
			source: "/media/world/pickaxe.png",
		},
	],
};

export function Hero() {
	return (
		<section
			data-ui="Hero"
			className="home-hero"
		>
			<div className="hero-atmosphere" />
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
			<div className="hero-invitation">
				<h1>
					What if
					<br />
					you tried <em>this?</em>
				</h1>
				<p className="hero-description">
					A cozy offline game about following your curiosity. Put things together. See
					what happens. Build a world of your own.
				</p>
				<a
					className="button"
					href="/download/"
				>
					Step into Serakki <span>↗</span>
				</a>
				<p className="hero-availability">
					Free during the playtest · Mac, Windows &amp; Linux
				</p>
			</div>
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
		</section>
	);
}
