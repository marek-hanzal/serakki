import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
export function GameplaySample() {
	return (
		<section
			data-ui="GameplaySample"
			className="gameplay-section section"
			id="gameplay"
		>
			<figure className="gameplay-demo wrap">
				<figcaption>
					<h2>A glimpse of Serakki in play.</h2>
					<p>
						A small taste of the basic gameplay: gathering supplies, trying
						combinations, and building from there.
					</p>
				</figcaption>
				<video
					controls
					playsInline
					preload="none"
					poster={readWebsiteImageSourceFn("gameplay")}
					width="1920"
					height="1222"
				>
					<source
						src="/media/gameplay.mp4"
						type="video/mp4"
					/>
				</video>
			</figure>
		</section>
	);
}
