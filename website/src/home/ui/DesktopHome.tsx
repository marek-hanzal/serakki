import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { WorldDiscoveries } from "./WorldDiscoveries";
import { SerakkiExperience } from "./SerakkiExperience";
import { FurtherExperiments } from "./FurtherExperiments";
import { HomeStory } from "./HomeStory";
import { DownloadChoices } from "../../download/ui/DownloadChoices";
import { DownloadWorld } from "../../download/ui/DownloadWorld";
import { AgentInvitation } from "./AgentInvitation";
import { makingPool, authoringPool, arrivalPool } from "./homeAnimationPools";
import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { desktopMediaQuery, useDesktopViewport } from "../../viewport/ui/useDesktopViewport";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { useCallback, useState } from "react";
import { ProductionDemo } from "../../production-demo/ui/ProductionDemo";
import { EditorPreview } from "../../editor-demo/ui/EditorPreview";
import { DesktopHero } from "./DesktopHero";
import { MakingBear } from "./MakingBear";
import { EdgeEasterEggPool } from "./EdgeEasterEggPool";
import { PlayInvitation } from "./PlayInvitation";

export function DesktopHome() {
	const desktop = useDesktopViewport(true);
	return desktop ? <DesktopHomeContent /> : null;
}

// Retire the complete runtime and story state when this composition leaves its viewport.
function DesktopHomeContent() {
	const [bearHealed, setBearHealed] = useState(false);
	const healBearFn = useCallback(() => setBearHealed(true), []);
	const resetBearFn = useCallback(() => setBearHealed(false), []);
	return (
		<div
			className="home-desktop"
			data-ui="DesktopHome"
		>
			<DesktopHero />
			<PlayInvitation />
			<WorldDiscoveries />
			<section
				className="home-arrival"
				id="mini"
				data-ui="HomeArrival"
			>
				<ArtworkImage
					className="arrival-flowers"
					src={readWebsiteImageSourceFn("world-sunflowers")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="arrival-tree"
					src={readWebsiteImageSourceFn("world-tree")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<div className="arrival-welcome">
					<DownloadWorld />
					<div
						className="arrival-thought"
						id="download"
					>
						<HomeStory story="arrival" />
						<p className="mini-boundary">
							Play community worlds, too. Mini plays them; the full Editor makes them.
						</p>
					</div>
				</div>
				<div className="arrival-downloads">
					<DownloadChoices />
				</div>
				<EdgeEasterEggPool
					row="arrival"
					animations={arrivalPool}
					repeatWhileVisible
				/>
			</section>
			<SerakkiExperience />
			<section
				className="home-making"
				data-ui="HomeMaking"
			>
				<div className="making-thought">
					<HomeStory story="making" />
					<svg
						className="making-stitches"
						viewBox="0 0 200 50"
						fill="none"
					>
						<path
							d="M4 8 Q95 15 196 48"
							strokeOpacity="0.25"
						/>
						<path d="m28 5 12 12 m-13-1 14-10 m21 5 12 14 m-13-1 14-11 m21 6 12 14 m-13-1 14-11 m21 7 12 14 m-13-1 14-11 m21 6 12 14 m-13-1 14-11" />
					</svg>
				</div>
				<div className="making-workbench">
					<Hydrate when={media(desktopMediaQuery)}>
						<ProductionDemo
							onStartFn={healBearFn}
							onRestartFn={resetBearFn}
						/>
					</Hydrate>
					<MakingBear healed={bearHealed} />
				</div>
				<EdgeEasterEggPool
					row="making"
					animations={makingPool}
				/>
			</section>
			<section
				className="home-authoring"
				id="editor"
				data-ui="HomeAuthoring"
			>
				<ArtworkImage
					className="authoring-portal"
					src={readWebsiteImageSourceFn("world-workshop-portal")}
					width="1254"
					height="1254"
					loading="lazy"
					alt="A portal to a workshop full of possibilities."
				/>
				<ArtworkImage
					className="authoring-flying-pig"
					src={readWebsiteImageSourceFn("world-flying-pig")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<div className="authoring-thought">
					<HomeStory story="authoring" />
				</div>
				<EditorPreview />
				<div className="authoring-steps">
					<article>
						<h3>Invent it.</h3>
						<p>Creatures, recipes, art and music. Give them your rules.</p>
					</article>
					<article>
						<h3>Play it.</h3>
						<p>The Board plays alongside your edits. Change a rule. Try again.</p>
					</article>
					<article>
						<h3>Pass it on.</h3>
						<p>Build a Mini world for other people to play for free.</p>
					</article>
				</div>
				<EdgeEasterEggPool
					row="authoring"
					animations={authoringPool}
				/>
			</section>

			<AgentInvitation />
			<FurtherExperiments />
		</div>
	);
}
