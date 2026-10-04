import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { ScrollArtwork } from "../../scroll-artwork/ui/ScrollArtwork";
import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { BoardDemo } from "../../board-demo/ui/BoardDemo";
import { desktopMediaQuery } from "../../viewport/ui/useDesktopViewport";
import { homeProductFacts } from "../config/homeProductFacts";

const experienceCharacterVariants = [
	{
		source: readWebsiteImageSourceFn("world-leprechaun"),
	},
];

const experienceFeatures = [
	{
		text: homeProductFacts.experienceFeatures[0],
		source: readWebsiteImageSourceFn("world-treasure-chest"),
	},
	{
		text: homeProductFacts.experienceFeatures[1],
		source: readWebsiteImageSourceFn("world-haunted-castle"),
	},
	{
		text: homeProductFacts.experienceFeatures[2],
		source: readWebsiteImageSourceFn("world-architect"),
	},
];

export function SerakkiExperience() {
	return (
		<section
			className="home-experience"
			data-ui="SerakkiExperience"
			id="serakki"
		>
			<div className="experience-atmosphere">
				<ArtworkImage
					className="experience-portal"
					src={readWebsiteImageSourceFn("world-industrial-portal")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
			</div>
			<div className="experience-heading">
				<div>
					<p className="experience-eyebrow">The full game</p>
					<h2>
						Serakki.
						<em>Go all in.</em>
					</h2>
				</div>
				<ScrollArtwork
					className="experience-character"
					initialSource={readWebsiteImageSourceFn("world-unicorn")}
					variants={experienceCharacterVariants}
				/>
			</div>
			<div className="experience-playground">
				<div
					className="experience-board"
					id="gameplay"
				>
					<Hydrate when={media(desktopMediaQuery)}>
						<BoardDemo demo="gameplay" />
					</Hydrate>
				</div>
				<div className="experience-offer">
					<p className="experience-lead">{homeProductFacts.experienceDescription}</p>
					<ul className="experience-includes">
						{experienceFeatures.map((feature) => (
							<li key={feature.text}>
								<ArtworkImage
									src={feature.source}
									width="1254"
									height="1254"
									loading="lazy"
									alt=""
								/>
								<span>{feature.text}</span>
							</li>
						))}
					</ul>
				</div>
			</div>
			<div className="experience-store">
				<div className="experience-steam">
					<strong>{homeProductFacts.experienceSteam}</strong>
				</div>
			</div>
		</section>
	);
}
