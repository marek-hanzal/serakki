import { OnlineInvitation } from "./OnlineInvitation";
import { EditionAction } from "./EditionAction";
import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~web/site-artwork/fn/readWebsiteImageSourceFn";
import { useDesktopViewport } from "~web/site-shell/ui/useDesktopViewport";
import { homeProductFacts } from "~web/site-home/constant/homeProductFacts";
import { MobileBear } from "~web/site-home/ui/MobileBear";
import { MobileHero } from "~web/site-home/ui/MobileHero";
import { MobileCuriosity } from "~web/site-home/ui/MobileCuriosity";
import { MobileExperience } from "~web/site-home/ui/MobileExperience";
import { MobileAuthoring } from "~web/site-home/ui/MobileAuthoring";
import { MobileAgents } from "~web/site-home/ui/MobileAgents";

/** Mobile owns its illustrated journey and story state independently of desktop demos. */
export function MobileHome() {
	const desktop = useDesktopViewport();
	return desktop ? null : <MobileHomeContent />;
}

function MobileHomeContent() {
	return (
		<div
			className="home-mobile w-[min(100%,_720px)] relative pb-[12px] mx-auto"
			data-ui="MobileHome"
		>
			<MobileHero />
			<MobileCuriosity />
			<OnlineInvitation />
			<MobileExperience />
			<MobileAuthoring />
			<section
				className="mt-[40px] px-[24px] pt-[16px] pb-[52px]"
				data-ui="MobileMaking"
			>
				<h2 className="text-[clamp(34px,9.5vw,48px)] leading-[1.08] text-balance">
					<span data-nosnippet="">
						Cute on the surface…<em className="block">…dark secrets underneath.</em>
					</span>
				</h2>
				<p className="mt-6 mb-0 text-[18px] text-panel-text">
					{homeProductFacts.making.mobile}
				</p>
				<div className="relative w-[min(100%,_380px)] mt-[28px] mb-0 aspect-square mx-auto">
					<MobileBear />
					<ArtworkImage
						className="drop-shadow-[0_10px_15px_color-mix(in_srgb,var(--color-media)_43.922%,transparent)] absolute w-[38%] h-[38%] left-[-3%] bottom-0 rotate-[-7deg]"
						src={readWebsiteImageSourceFn("Healing Kit")}
						width="512"
						height="512"
						loading="lazy"
						alt=""
					/>
				</div>
			</section>
			<MobileAgents />
			<section
				className="mobile-farewell m-0 pt-[20px] px-[24px] pb-[24px] rounded-[0_52px_18px_0] shadow-scene relative isolate bg-paper text-ink"
				data-ui="MobileFarewell"
			>
				<ArtworkImage
					className="drop-shadow-[0_8px_12px_color-mix(in_srgb,var(--color-ink)_18.824%,transparent)] block w-[min(100%,_300px)] mt-[-36px] mb-[12px] h-auto mx-auto"
					src={readWebsiteImageSourceFn("world-lit-base-camp")}
					width="1024"
					height="1024"
					loading="lazy"
					alt=""
				/>
				<h2 className="leading-[1.08] text-balance text-[clamp(34px,_9.5vw,_48px)]">
					<span data-nosnippet="">
						Your next “what if?”
						<em className="block text-accent-paper mt-[5px]">starts here.</em>
					</span>
				</h2>
				<p className="text-[15px] text-muted-paper mt-[16px] mx-0 mb-0 leading-[1.6]">
					{homeProductFacts.finalInvitation}
				</p>
				<EditionAction
					className="mt-6 w-full"
					label="Explore the editions"
				/>
			</section>
		</div>
	);
}
