import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { ScrollArtwork } from "~/scroll-artwork/ui/ScrollArtwork";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import { BoardDemo } from "~/board-demo/ui/BoardDemo";
import { homeProductFacts } from "~/site-home/config/homeProductFacts";
import { WorldDiscoveries } from "./WorldDiscoveries";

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
			className="home-experience w-[calc(100%_-_var(--scene-inset))] isolate relative pt-[65px] px-0 pb-[45px] mt-[-24px] mr-[var(--scene-inset)] mb-0 ml-0 z-[1] text-paper rounded-[0_88px_24px_0]"
			data-ui="SerakkiExperience"
			id="serakki"
		>
			<div className="experience-atmosphere absolute inset-0 rounded-[inherit] overflow-hidden pointer-events-none">
				<ArtworkImage
					className="experience-portal blur-[5px] absolute w-[1500px] h-[1500px] top-[-360px] left-[calc(50%_-_600px)] object-contain rotate-[-12deg] opacity-[0.08]"
					src={readWebsiteImageSourceFn("world-industrial-portal")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
			</div>
			<div className="relative z-[2] w-[1120px] m-auto">
				<div className="relative z-[2]">
					<h2 className="flex items-baseline gap-[32px] text-[106px] text-shadow-[0_8px_35px_color-mix(in_srgb,var(--color-ink)_37.647%,transparent)]">
						Serakki.
						<em className="text-accent text-[64px] rotate-[-4deg]">
							<span data-nosnippet="">Go all in.</span>
						</em>
					</h2>
				</div>
			</div>
			<ScrollArtwork
				className="experience-character absolute top-[-60px] right-[40px] z-[2] w-[260px] h-[260px] object-contain pointer-events-none"
				alt="A fantasy character from Serakki's world."
				initialSource={readWebsiteImageSourceFn("world-unicorn")}
				variants={experienceCharacterVariants}
			/>
			<div className="relative z-[1] w-[1120px] mt-[35px] mb-0 grid grid-cols-[700px_360px] items-center gap-[60px] mx-auto">
				<div
					className="experience-board relative z-[1] w-[700px]"
					id="gameplay"
				>
					<BoardDemo
						frameClassName="aspect-[7/5] rounded-[16px] border border-border-dark shadow-[0_30px_65px_-25px_color-mix(in_srgb,var(--color-media)_73.333%,transparent),0_0_45px_-15px_color-mix(in_srgb,var(--color-portal-glow)_25.098%,transparent)]"
						demo="gameplay"
					/>
					<p className="mt-6 mb-0 text-[18px] leading-[1.6] text-paper">
						<strong className="mb-2 block text-[26px] leading-[1.3] text-accent">
							{homeProductFacts.autonomy.title}
						</strong>
						{homeProductFacts.autonomy.description}
					</p>
				</div>
				<div className="flex flex-col">
					<p className="text-[30px] font-semibold leading-[1.25] tracking-[-0.025em] mt-0 mx-0 mb-[28px]">
						{homeProductFacts.experienceDescription.map((part) =>
							typeof part === "string" ? (
								part
							) : (
								<em
									key={part.emphasis}
									className="text-accent not-italic"
								>
									{part.emphasis}
								</em>
							),
						)}
					</p>
					<ul className="list-none m-0 p-0 grid gap-[20px]">
						{experienceFeatures.map((feature) => (
							<li
								key={feature.title}
								className="flex items-center gap-[18px] text-[20px] font-semibold leading-[1.25]"
							>
								<ArtworkImage
									src={feature.source}
									width="1254"
									height="1254"
									loading="lazy"
									alt=""
									className="flex-[0_0_90px] w-[90px] h-[90px] object-contain drop-shadow-[0_8px_12px_color-mix(in_srgb,var(--color-media)_50.196%,transparent)]"
								/>
								<div>
									<strong className="block font-semibold">{feature.title}</strong>
									<p className="text-[17px] font-normal leading-[1.55] text-paper mt-[6px] mx-0 mb-0">
										{feature.description}
									</p>
								</div>
							</li>
						))}
					</ul>
				</div>
			</div>
			<div className="relative z-[1] mx-auto mt-8 w-[1120px] border-t border-border-dark pt-7">
				<p className="mb-0 text-[19px] text-panel-text">
					From a handful of grain to lunch. Your economy has to start somewhere.
				</p>
				<WorldDiscoveries />
			</div>
		</section>
	);
}
