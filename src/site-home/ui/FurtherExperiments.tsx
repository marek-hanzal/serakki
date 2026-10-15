import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import { PrimaryDownload } from "~/site-download/ui/PrimaryDownload";

/** Close the journey with the player's choice, without acquiring another game session. */
export function FurtherExperiments() {
	return (
		<section
			className="home-experiments"
			data-ui="FurtherExperiments"
			id="experiments"
		>
			<div
				className="experiments-farewell"
				data-ui="FinalPlayInvitation"
			>
				<div className="farewell-copy">
					<h3>
						<span data-nosnippet="">
							Your next “what if?”
							<em>starts here.</em>
						</span>
					</h3>
					<p>Free to play. Offline. Mac, Windows & Linux.</p>
					<PrimaryDownload />
				</div>
				<ArtworkImage
					className="farewell-camp"
					src={readWebsiteImageSourceFn("world-lit-base-camp")}
					width="1024"
					height="1024"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="farewell-kit"
					src={readWebsiteImageSourceFn("world-packed-tent")}
					width="640"
					height="640"
					loading="lazy"
					alt=""
				/>
			</div>
		</section>
	);
}
