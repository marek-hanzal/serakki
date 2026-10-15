import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import { WorldDiscoveries } from "~/site-home/ui/WorldDiscoveries";
import { SerakkiExperience } from "~/site-home/ui/SerakkiExperience";
import { FurtherExperiments } from "~/site-home/ui/FurtherExperiments";
import { HomeStory } from "~/site-home/ui/HomeStory";
import { AgentInvitation } from "~/site-home/ui/AgentInvitation";
import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { desktopMediaQuery, useDesktopViewport } from "~/ui/ui/useDesktopViewport";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { useCallback, useState } from "react";
import { ProductionDemo } from "~/production-demo/ui/ProductionDemo";
import { EditorPreview } from "~/editor-demo/ui/EditorPreview";
import { DesktopHero } from "~/site-home/ui/DesktopHero";
import { MakingBear } from "~/site-home/ui/MakingBear";
import { PlayInvitation } from "~/site-home/ui/PlayInvitation";
import { PageArtwork } from "~/site-home/ui/PageArtwork";
import { homeProductFacts } from "~/site-home/config/homeProductFacts";

export function DesktopHome() {
	const desktop = useDesktopViewport(true);
	return desktop ? <DesktopHomeContent /> : null;
}

// Retire the complete runtime and story state when this composition leaves its viewport.
function DesktopHomeContent() {
	const [bearHealed, setBearHealed] = useState(false);
	const healBearFn = useCallback(() => setBearHealed(true), []);
	return (
		<div
			className="home-desktop"
			data-ui="DesktopHome"
		>
			<PageArtwork />
			<DesktopHero />
			<PlayInvitation />
			<WorldDiscoveries />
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
						<ProductionDemo onStartFn={healBearFn} />
					</Hydrate>
					<MakingBear healed={bearHealed} />
				</div>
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

				<div className="authoring-thought">
					<HomeStory story="authoring" />
				</div>
				<EditorPreview />
				<div className="authoring-steps">
					<article>
						<h3>Invent it.</h3>
						<p>{homeProductFacts.editor.invent}</p>
					</article>
					<article>
						<h3>Play it.</h3>
						<p>{homeProductFacts.editor.play}</p>
					</article>
					<article>
						<h3>Pass it on.</h3>
						<p>{homeProductFacts.editor.share}</p>
					</article>
				</div>
			</section>

			<AgentInvitation />
			<FurtherExperiments />
		</div>
	);
}
