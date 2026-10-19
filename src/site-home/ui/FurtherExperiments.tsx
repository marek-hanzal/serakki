import { homeProductFacts } from "~/site-home/config/homeProductFacts";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import { RegistrationAction } from "./RegistrationAction";

/** Close the journey with the player's choice, without acquiring another game session. */
export function FurtherExperiments() {
	return (
		<section
			className="home-experiments relative pt-[65px] px-0 pb-[90px] mt-[-20px] mr-[var(--scene-inset)] mb-0 ml-0 z-[1] text-ink rounded-[0_88px_24px_0] w-[calc(100%_-_var(--scene-inset))] isolate"
			data-ui="FurtherExperiments"
			id="experiments"
		>
			<div
				className="experiments-farewell shadow-[0_30px_50px_-35px_color-mix(in_srgb,var(--color-ink)_56.471%,transparent)] relative block w-[1120px] min-h-[370px] my-0 p-[50px] isolate text-paper rounded-[65px_24px_65px_24px] mx-auto"
				data-ui="FinalPlayInvitation"
			>
				<div className="relative z-[2] w-[620px]">
					<h3 className="font-display text-[58px] font-[750] leading-[1.05] tracking-[-0.035em] m-0">
						<span data-nosnippet="">
							Your next “what if?”
							<em className="block text-accent text-[74px]">starts here.</em>
						</span>
					</h3>
					<p className="text-[19px] text-panel-text my-[24px] mx-0">
						{homeProductFacts.finalInvitation}
					</p>
					<RegistrationAction
						className="w-[450px]"
						label="Start my adventure"
					/>
				</div>
				<ArtworkImage
					className="drop-shadow-[0_20px_25px_color-mix(in_srgb,var(--color-media)_40%,transparent)] absolute pointer-events-none object-contain w-[450px] h-[450px] right-[-10px] bottom-[-25px]"
					src={readWebsiteImageSourceFn("world-lit-base-camp")}
					width="1024"
					height="1024"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="drop-shadow-[0_15px_15px_color-mix(in_srgb,var(--color-media)_33.333%,transparent)] absolute pointer-events-none object-contain z-[1] w-[170px] h-[170px] right-[-25px] bottom-[-35px] rotate-[5deg]"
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
