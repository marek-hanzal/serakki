import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { WorldDiscoveries } from "./WorldDiscoveries";
import { SerakkiExperience } from "./SerakkiExperience";
import { FurtherExperiments } from "./FurtherExperiments";
import { HomeStory } from "./HomeStory";
import { DownloadChoices } from "../../download/ui/DownloadChoices";
import { DownloadWorld } from "../../download/ui/DownloadWorld";
import { AgentInvitation } from "./AgentInvitation";
import { companionVariants } from "../config/homeArtwork";
import { curiosityPool, makingPool, authoringPool, arrivalPool } from "./homeAnimationPools";
import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { desktopMediaQuery, useDesktopViewport } from "../../viewport/ui/useDesktopViewport";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { useCallback, useState } from "react";
import { BoardDemo } from "../../board-demo/ui/BoardDemo";
import { ProductionDemo } from "../../production-demo/ui/ProductionDemo";
import { EditorPreview } from "../../editor-demo/ui/EditorPreview";
import { DesktopHero } from "./DesktopHero";
import { MakingBear } from "./MakingBear";
import { EdgeEasterEggPool } from "./EdgeEasterEggPool";
import { ScrollArtwork } from "../../scroll-artwork/ui/ScrollArtwork";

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
			<section
				className="home-curiosity"
				id="game"
				data-ui="HomeCuriosity"
			>
				<ArtworkImage
					className="curiosity-sunflowers"
					src={readWebsiteImageSourceFn("world-sunflowers")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="curiosity-crystal"
					src={readWebsiteImageSourceFn("world-amethyst")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<ScrollArtwork
					className="curiosity-companions"
					initialSource={readWebsiteImageSourceFn("world-puppy-with-fawn")}
					variants={companionVariants}
				/>

				<div className="curiosity-thought">
					<HomeStory story="curiosity" />
				</div>
				<div className="curiosity-fire">
					<Hydrate when={media(desktopMediaQuery)}>
						<BoardDemo demo="home-01" />
					</Hydrate>
				</div>
				<p className="curiosity-aside">
					Some things just work.
					<br />
					Others surprise you.
					<br />
					<span>That’s why you try.</span>
				</p>
				<div className="curiosity-tools">
					<Hydrate when={media(desktopMediaQuery)}>
						<BoardDemo demo="home-02" />
					</Hydrate>
				</div>
				<EdgeEasterEggPool
					row="curiosity"
					animations={curiosityPool}
				/>
			</section>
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
							Play community worlds made for Mini, too. No Editor — just pick a world
							and go.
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
						<h3>Make it.</h3>
						<p>
							Recipes, creatures, art and music. Make the rules as strange as you
							like.
						</p>
					</article>
					<article>
						<h3>Try it.</h3>
						<p>The live Board runs your game while you work. Bad idea? Change it.</p>
					</article>
					<article>
						<h3>Set it loose.</h3>
						<p>
							Build a game package. Other people can play your Mini worlds for free.
						</p>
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
