import { OnlineInvitation } from "./OnlineInvitation";
import { readWebsiteImageSourceFn } from "~web/site-artwork/fn/readWebsiteImageSourceFn";
import { SerakkiExperience } from "~web/site-home/ui/SerakkiExperience";
import { FurtherExperiments } from "~web/site-home/ui/FurtherExperiments";
import { HomeStory } from "~web/site-home/ui/HomeStory";
import { AgentInvitation } from "~web/site-home/ui/AgentInvitation";
import { useDesktopViewport } from "~web/site-shell/ui/useDesktopViewport";
import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { useCallback, useState } from "react";
import { ProductionDemo } from "~web/production-demo/ui/ProductionDemo";
import { StudioPreview } from "~web/studio-demo/ui/StudioPreview";
import { DesktopHero } from "~web/site-home/ui/DesktopHero";
import { MakingBear } from "~web/site-home/ui/MakingBear";
import { PlayInvitation } from "~web/site-home/ui/PlayInvitation";
import { PageArtwork } from "~web/site-home/ui/PageArtwork";
import { homeProductFacts } from "~web/site-home/constant/homeProductFacts";

export function DesktopHome() {
	const desktop = useDesktopViewport(true);
	return desktop ? <DesktopHomeContent /> : null;
}

// Retire the complete runtime and story state when this composition leaves its viewport.
function DesktopHomeContent() {
	const [bearHealed, setBearHealedFn] = useState(false);
	const healBearFn = useCallback(() => setBearHealedFn(true), []);
	return (
		<div
			className="home-desktop [container-type:inline-size] relative isolate"
			data-ui="DesktopHome"
		>
			<PageArtwork />
			<DesktopHero />
			<PlayInvitation />
			<OnlineInvitation />
			<SerakkiExperience />
			<section
				className="home-authoring w-[calc(100%_-_var(--scene-inset))] isolate relative pt-[90px] px-0 pb-[85px] mt-[-24px] mr-0 mb-0 ml-[var(--scene-inset)] z-[1] text-ink rounded-[88px_0_0_24px] [&_em]:text-accent-paper"
				id="studio"
				data-ui="HomeAuthoring"
			>
				<ArtworkImage
					className="drop-shadow-[12px_20px_28px_color-mix(in_srgb,var(--color-accent-paper)_13.333%,transparent)] absolute w-[430px] h-[430px] top-[-34px] left-[calc(50%_-_550px)] z-[1] pointer-events-none rotate-[-8deg]"
					src={readWebsiteImageSourceFn("world-workshop-portal")}
					width="1254"
					height="1254"
					loading="lazy"
					alt="A portal to a workshop full of possibilities."
				/>

				<div className="w-[540px] ml-[calc(50%_+_20px)] relative z-[2]">
					<HomeStory story="authoring" />
					<p className="mt-5 text-[19px] text-muted-paper">
						{homeProductFacts.studio.context}
					</p>
				</div>
				<StudioPreview />
				<p className="relative z-[2] mx-auto mt-8 mb-0 w-[1120px] text-[17px] text-ink">
					That’s the actual Studio. Try it here; this temporary playground resets when you
					leave.
				</p>
				<div className="relative z-[2] w-[1120px] mt-[45px] mb-0 grid grid-cols-3 gap-[55px] [&_article]:border-t-2 [&_article]:border-accent-paper/55 mx-auto">
					<article className="pt-[24px]">
						<h3 className="text-[30px] font-semibold">Invent it.</h3>
						<p className="text-muted-paper text-[18px] leading-[1.6] m-0">
							{homeProductFacts.studio.invent}
						</p>
					</article>
					<article className="pt-[24px]">
						<h3 className="text-[30px] font-semibold">Play it.</h3>
						<p className="text-muted-paper text-[18px] leading-[1.6] m-0">
							{homeProductFacts.studio.play}
						</p>
					</article>
					<article className="pt-[24px]">
						<h3 className="text-[30px] font-semibold">Pass it on.</h3>
						<p className="text-muted-paper text-[18px] leading-[1.6] m-0">
							{homeProductFacts.studio.share}
						</p>
					</article>
				</div>
				<div className="relative z-[2] mx-auto mt-10 w-[1120px] border-t border-border-paper pt-6 text-muted-paper">
					<h3 className="text-[24px] text-ink">{homeProductFacts.outlook.title}</h3>
					<p className="mb-0 max-w-[920px] text-[17px]">
						{homeProductFacts.outlook.description}
					</p>
				</div>
			</section>
			<section
				className="relative isolate z-[1] py-[72px] px-0 [&_[data-ui=ProductionDemo]]:relative [&_[data-ui=ProductionDemo]]:z-[2] [&_[data-ui=ProductionDemo]]:m-0 [&_[data-ui=ProductionDemoFrame]]:h-[744px] [&_[data-ui=ProductionDemoFrame]]:border [&_[data-ui=ProductionDemoFrame]]:border-border-dark [&_[data-ui=ProductionDemoFrame]]:shadow-[0_25px_60px_var(--color-media)]"
				data-ui="HomeMaking"
				onLoadCapture={(event) => {
					// The landing lets wheel scrolling leave the otherwise sealed product document.
					if (event.target instanceof HTMLIFrameElement)
						event.target.contentDocument?.body.style.setProperty(
							"overscroll-behavior-y",
							"auto",
						);
				}}
			>
				<div className="w-[1120px] relative z-[1] [&_h2]:text-[60px] mx-auto">
					<HomeStory story="making" />
					<p className="mt-6 mb-0 max-w-[740px] text-[20px] text-panel-text">
						<strong className="text-accent">
							{homeProductFacts.making.invitation}
						</strong>{" "}
						{homeProductFacts.making.instruction}
					</p>
				</div>
				<div className="w-[1120px] relative z-[1] mt-[40px] mx-auto">
					<ProductionDemo onStartFn={healBearFn} />
					<MakingBear healed={bearHealed} />
				</div>
			</section>

			<AgentInvitation />
			<FurtherExperiments />
		</div>
	);
}
