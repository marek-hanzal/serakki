import { useMemo, type RefObject } from "react";
import { ScrollArtwork } from "../../scroll-artwork/ui/ScrollArtwork";

export function Hero({
	authoringHeadingRef,
}: {
	readonly authoringHeadingRef: RefObject<HTMLHeadingElement | null>;
}) {
	const heroRules = useMemo(
		() => ({
			portal: [
				{
					landmarkRef: authoringHeadingRef,
					source: "/media/world/mining-portal.png",
				},
			],
			camp: [
				{
					landmarkRef: authoringHeadingRef,
					source: "/media/world/gem-mine.png",
				},
			],
			cow: [
				{
					landmarkRef: authoringHeadingRef,
					source: "/media/world/pickaxe.png",
				},
			],
		}),
		[
			authoringHeadingRef,
		],
	);
	return (
		<section
			data-ui="Hero"
			className="home-hero"
		>
			<div className="hero-atmosphere" />
			<img
				className="hero-tree"
				src="/media/world/tree.png"
				width="1254"
				height="1254"
				alt=""
			/>
			<ScrollArtwork
				className="hero-portal"
				initialSource="/media/world/forest-portal.png"
				rules={heroRules.portal}
			/>
			<div className="hero-invitation">
				<h1>
					What if
					<br />
					you tried <em>this?</em>
				</h1>
				<p className="hero-description">
					A cozy offline game about following your curiosity. Put things together. See
					what happens. Make a little world of your own.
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
				rules={heroRules.camp}
			/>
			<ScrollArtwork
				className="hero-cow"
				initialSource="/media/world/amethyst-cow.png"
				rules={heroRules.cow}
			/>
		</section>
	);
}
