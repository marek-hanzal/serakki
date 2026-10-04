import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { ScrollArtwork } from "../../scroll-artwork/ui/ScrollArtwork";
import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { BoardDemo } from "../../board-demo/ui/BoardDemo";
import { desktopMediaQuery } from "../../viewport/ui/useDesktopViewport";
import { homeProductFacts } from "../config/homeProductFacts";
import { Cog } from "lucide-react";

const experienceCharacterVariants = [
	{
		source: readWebsiteImageSourceFn("world-leprechaun"),
	},
];

const experienceFeatures = [
	{
		...homeProductFacts.experienceFeatures[0],
		source: readWebsiteImageSourceFn("world-treasure-chest"),
	},
	{
		...homeProductFacts.experienceFeatures[1],
		source: readWebsiteImageSourceFn("world-haunted-castle"),
	},
	{
		...homeProductFacts.experienceFeatures[2],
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
						<em>
							<span data-nosnippet="">Go all in.</span>
						</em>
					</h2>
				</div>
				<ScrollArtwork
					className="experience-character"
					alt="A fantasy character from Serakki's world."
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
					<p className="experience-lead">
						{homeProductFacts.experienceDescription.map((part) =>
							typeof part === "string" ? (
								part
							) : (
								<em key={part.emphasis}>{part.emphasis}</em>
							),
						)}
					</p>
					<ul className="experience-includes">
						{experienceFeatures.map((feature) => (
							<li key={feature.title}>
								<ArtworkImage
									src={feature.source}
									width="1254"
									height="1254"
									loading="lazy"
									alt=""
								/>
								<div>
									<strong>{feature.title}</strong>
									<p>{feature.description}</p>
								</div>
							</li>
						))}
					</ul>
				</div>
			</div>
			<div className="experience-store">
				<div className="experience-steam">
					<div className="experience-steam-gears">
						<Cog strokeWidth={1.4} />
						<Cog strokeWidth={1.4} />
					</div>
					<div>
						<span>In development</span>
						<strong>{homeProductFacts.experienceSteam}</strong>
					</div>
				</div>
			</div>
		</section>
	);
}
