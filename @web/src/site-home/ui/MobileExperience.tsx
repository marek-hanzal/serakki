import { ItemArtwork } from "~/primitive/ui/ItemArtwork";
import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~web/site-artwork/fn/readWebsiteImageSourceFn";
import { readWebsiteResourceUrlFn } from "~web/site-artwork/fn/readWebsiteResourceUrlFn";
import { siteContent } from "~web/site-home/constant/siteContent";
import { homeProductFacts } from "~web/site-home/constant/homeProductFacts";
import { MobileExperienceCharacter } from "~web/site-home/ui/MobileExperienceCharacter";

const mobileExperienceFeatures = [
	{
		source: readWebsiteImageSourceFn("world-treasure-chest"),
		...homeProductFacts.experienceFeatures[0],
	},
	{
		source: readWebsiteImageSourceFn("world-haunted-castle"),
		...homeProductFacts.experienceFeatures[1],
	},
	{
		source: readWebsiteImageSourceFn("world-architect"),
		...homeProductFacts.experienceFeatures[2],
	},
];

export function MobileExperience() {
	return (
		<section
			className="mobile-experience shadow-scene relative isolate m-0 pt-[28px] px-[24px] pb-[32px] rounded-[52px_0_0_18px]"
			id="mobile-serakki"
			data-ui="MobileExperience"
		>
			<div className="absolute inset-0 z-[-1] overflow-hidden rounded-[inherit] pointer-events-none">
				<ArtworkImage
					src={readWebsiteImageSourceFn("world-industrial-portal")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
					className="absolute w-[900px] h-[900px] top-[-160px] left-[calc(50%_-_440px)] opacity-[0.08] rotate-[-12deg] blur-[5px]"
				/>
			</div>
			<MobileExperienceCharacter />
			<h2 className="leading-[1.08] text-balance relative text-[clamp(66px,_18vw,_86px)]">
				Serakki.
				<em className="block text-[clamp(36px,_10vw,_48px)] mt-[4px] mx-0 mb-[24px]">
					<span data-nosnippet="">Go all in.</span>
				</em>
			</h2>
			<figure
				className="my-6"
				data-ui="MobileGameplayPreview"
			>
				<ArtworkImage
					className="w-full h-auto rounded-media border border-border-dark"
					src={readWebsiteImageSourceFn("mobile-gameplay-preview")}
					width="1404"
					height="824"
					loading="lazy"
					alt="The Ore Mountains, a village and the Atlantic on the Jáchymov Board."
				/>
				<figcaption className="pt-3 text-[15px] text-panel-text">
					A real Serakki Board. Play on a computer; this is a preview.
				</figcaption>
			</figure>
			<p className="mb-6 text-[16px] leading-[1.6] text-paper">
				<strong className="mb-2 block text-[22px] leading-[1.3] text-accent">
					{homeProductFacts.story.title}
				</strong>
				{homeProductFacts.story.description}
			</p>
			<ul className="list-none m-0 p-0 grid gap-[24px]">
				{mobileExperienceFeatures.map((feature) => (
					<li
						key={feature.title}
						className="grid grid-cols-[64px_minmax(0,_1fr)] items-start gap-[14px]"
					>
						<ArtworkImage
							src={feature.source}
							width="384"
							height="384"
							loading="lazy"
							alt=""
							className="w-[64px] h-[64px] object-contain drop-shadow-[0_8px_12px_color-mix(in_srgb,var(--color-media)_50.196%,transparent)]"
						/>
						<div>
							<h3 className="text-[17px] font-semibold leading-[1.3] m-0">
								{feature.title}
							</h3>
							<p className="text-[16px] leading-[1.6] text-panel-text mt-[6px] mx-0 mb-0">
								{feature.description}
							</p>
						</div>
					</li>
				))}
			</ul>
			<p className="mt-6 mb-6 text-[16px] leading-[1.6] text-panel-text">
				<strong className="mb-2 block text-paper">{homeProductFacts.autonomy.title}</strong>
				{homeProductFacts.autonomy.description}
			</p>
			<p className="mb-4 text-[16px] leading-[1.6] text-panel-text">
				{homeProductFacts.story.connections}
			</p>
			<MobileDiscoveryChain />
		</section>
	);
}

function MobileDiscoveryChain() {
	return (
		<section
			className="py-[24px]"
			data-ui="MobileDiscoveries"
		>
			<ol className="grid grid-cols-4 gap-[12px] list-none my-0 p-0 max-w-[520px] mx-auto">
				{siteContent.discoveries.map((item) => {
					return (
						<li
							key={item.uid}
							className="text-center"
						>
							<div
								className="drop-shadow-[0_8px_20px_color-mix(in_srgb,var(--color-portal-glow)_9.412%,transparent)] w-[min(100%,_210px)] aspect-square m-auto"
								style={{
									scale: item.artwork.scale,
								}}
							>
								<ItemArtwork
									className=" size-full"
									loading="lazy"
									sourceUrl={readWebsiteResourceUrlFn(item.artwork.artworkUid)}
								/>
							</div>
							<h3 className="text-[16px] font-semibold mt-[12px] mx-0 mb-0">
								{item.description}
							</h3>
						</li>
					);
				})}
			</ol>
		</section>
	);
}
