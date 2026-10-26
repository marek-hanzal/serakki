import { OnlineInvitation } from "./OnlineInvitation";
import { Link } from "@tanstack/react-router";
import { RegistrationAction } from "./RegistrationAction";
import { RegistrationAvailability } from "~/registration/ui/RegistrationAvailability";
import { websiteDiscoverySlots } from "~/site-playground/constant/websiteDiscoverySlots";
import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~/site-playground/fn/readWebsiteImageSourceFn";
import { readWebsiteResourceUrlFn } from "~/site-playground/fn/readWebsiteResourceUrlFn";
import { websitePlayground } from "~/site-playground/config/websitePlayground";
import { readWebsiteBindingIssueFn } from "~/site-playground/fn/readWebsiteBindingIssueFn";
import { useDesktopViewport } from "~/ui/ui/useDesktopViewport";
import { homeProductFacts } from "~/site-home/constant/homeProductFacts";
import { MobileBear } from "~/site-home/ui/MobileBear";
import { MobileExperienceCharacter } from "~/site-home/ui/MobileExperienceCharacter";
import { useScrollArtworkController } from "~/scroll-artwork/ui/useScrollArtworkController";
import { companionVariants } from "~/site-home/constant/companionVariants";
import { heroVariants } from "~/site-home/constant/heroVariants";
import { useRef } from "react";
import { match } from "ts-pattern";
import { Gift, Sparkle } from "lucide-react";

const mobileCatSource = readWebsiteImageSourceFn("world-british-shorthair");
const mobileShornCatSource = readWebsiteImageSourceFn("world-british-shorthair-shorn");
const mobileCatVariants = [
	{
		source: readWebsiteImageSourceFn("world-fighting-british-shorthairs"),
	},
	{
		source: mobileShornCatSource,
	},
];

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
						src={readWebsiteResourceUrlFn("healing-kit")}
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
				<RegistrationAction
					className="mt-6 w-full"
					label="Start my adventure"
				/>
			</section>
		</div>
	);
}

function MobileHero() {
	const portal = useScrollArtworkController({
		initialSource: readWebsiteImageSourceFn("world-forest-portal"),
		variants: heroVariants.portal,
	});
	const camp = useScrollArtworkController({
		initialSource: readWebsiteImageSourceFn("world-base-camp"),
		variants: heroVariants.camp,
	});
	const detail = useScrollArtworkController({
		initialSource: readWebsiteImageSourceFn("world-packed-tent"),
		variants: heroVariants.detail,
	});
	return (
		<section
			className="pt-[var(--site-header-height)] px-[20px] pb-0"
			data-ui="MobileHero"
		>
			<div className="mobile-hero-scene relative isolate w-[min(100%,_520px)] mt-[10px] mb-0 aspect-square mx-auto">
				<MobileVisitArtwork
					className="drop-shadow-[0_12px_20px_color-mix(in_srgb,var(--color-workshop-glow)_14.51%,transparent)] w-[94%] h-[94%] left-[7%] top-[-3%] rotate-[-7deg]"
					hostRef={portal.hostRef}
					artwork={portal.artwork}
					loading="eager"
					fetchPriority="high"
				/>
				<MobileVisitArtwork
					className="w-[46%] h-[46%] left-[-5%] bottom-[20%] rotate-[-3deg]"
					hostRef={camp.hostRef}
					artwork={camp.artwork}
					loading="eager"
				/>
				<MobileVisitArtwork
					className="w-[24%] h-[24%] right-[1.5%] bottom-[20%]"
					hostRef={detail.hostRef}
					artwork={detail.artwork}
					loading="eager"
				/>
				<h1
					className="mobile-hero-question text-shadow-[3px_4px_0_var(--color-accent-paper)] absolute inset-0 m-0 font-display font-bold tracking-[-0.045em] text-[clamp(70px,_19vw,_110px)] leading-none pointer-events-none"
					data-nosnippet=""
				>
					<span className="absolute left-[-2%] top-[7%] rotate-[-5deg]">What…</span>
					<em className="absolute right-[-1%] bottom-[31%] isolate rotate-[-5deg] text-shadow-[2px_3px_0_var(--color-paper),0_6px_14px_color-mix(in_srgb,var(--color-media)_70.196%,transparent)]">
						…if?
					</em>
				</h1>
			</div>
			<div
				className="w-[calc(100%_+_40px)] mt-[-64px] mx-[-20px] mb-0 pt-[28px] px-[24px] pb-[24px] z-[1] shadow-scene relative isolate bg-paper text-ink rounded-[52px_0_0_18px]"
				data-ui="MobileMini"
			>
				<div className="absolute inset-0 z-[-1] overflow-hidden rounded-[inherit] pointer-events-none">
					<ArtworkImage
						src={readWebsiteImageSourceFn("world-packed-tent")}
						width="640"
						height="640"
						loading="lazy"
						alt=""
						className="absolute w-[320px] h-[320px] top-[-120px] right-[-120px] opacity-[0.15] rotate-[-14deg] blur-[8px]"
					/>
				</div>
				<h2 className="leading-[1.08] text-[clamp(34px,_9.5vw,_48px)] m-0">
					{homeProductFacts.account.heading.lead}
					<em className="block text-accent-paper">
						{homeProductFacts.account.heading.emphasis}
					</em>
				</h2>
				<div className="grid grid-cols-[minmax(0,_1fr)_94px] items-center gap-[12px] mt-[24px] mx-0 mb-[24px]">
					<p className="text-[15px] text-muted-paper m-0 leading-[1.65]">
						{homeProductFacts.account.invitation}
					</p>
					<svg
						className="rotate-[8deg] w-full h-auto"
						viewBox="0 0 120 110"
					>
						<rect
							x="12"
							y="16"
							width="100"
							height="70"
							rx="9"
							fill="var(--color-accent-paper)"
							opacity="0.25"
						/>
						<rect
							x="6"
							y="9"
							width="100"
							height="70"
							rx="9"
							fill="var(--color-ink)"
						/>
						<path
							d="M46 79V96H66V79M30 100H82"
							fill="none"
							stroke="var(--color-ink)"
							strokeWidth="5"
							strokeLinecap="round"
						/>
						<path
							d="M19 22H43V46H19ZM43 46H67V70H43ZM67 22H91V46H67Z"
							fill="var(--color-accent)"
							opacity="0.22"
						/>
						<Sparkle
							x={31}
							y={22}
							width={48}
							height={48}
							fill="var(--color-portal-glow)"
							stroke="none"
						/>
						<Sparkle
							x={87}
							y={-3}
							width={34}
							height={34}
							fill="var(--color-accent-paper)"
							stroke="none"
						/>
					</svg>
				</div>
				<p className="mt-0 mb-4 flex items-center justify-center gap-2 text-[17px] font-semibold text-accent-paper">
					<Gift className="size-5 shrink-0" />
					{homeProductFacts.account.offer}
				</p>
				<RegistrationAction className="w-full" />
				<RegistrationAvailability className="mt-4 text-center text-muted-paper" />
				<p className="mt-5 mb-0 text-center text-[15px] text-muted-paper">
					{homeProductFacts.account.steps}
				</p>
				<p className="mt-6 mb-0 text-center text-[13px] text-muted-paper">
					Already registered?{" "}
					<Link
						className="underline underline-offset-4 hover:text-accent-paper"
						to="/login"
						search={{
							return: homeProductFacts.account.destination,
						}}
					>
						Sign in
					</Link>
				</p>
			</div>
			<MobileCats />
		</section>
	);
}

function MobileCuriosity() {
	const companions = useScrollArtworkController({
		initialSource: readWebsiteImageSourceFn("world-puppy-with-fawn"),
		variants: companionVariants,
	});
	return (
		<section
			className="m-0 pt-[32px] px-[24px] pb-[28px] rounded-[0_52px_18px_0] shadow-scene relative isolate bg-paper text-ink"
			id="mobile-game"
			data-ui="MobileCuriosity"
		>
			<h2 className="leading-[1.08] text-balance relative z-[1] text-[clamp(34px,9.5vw,48px)]">
				<span data-nosnippet="">
					Follow a hunch.<em className="block text-accent-paper">Make a mess.</em>
				</span>
			</h2>
			<p className="text-[16px] text-muted-paper my-[20px] mx-0 leading-[1.6]">
				<span data-nosnippet="">{homeProductFacts.identity}</span>
			</p>
			<div className="mobile-curiosity-scene relative w-[min(100%,_300px)] mt-[20px] mb-0 isolate aspect-square mx-auto">
				<ArtworkImage
					className="w-[30%] h-[30%] left-[-7%] top-0 rotate-[-16deg] absolute object-contain drop-shadow-[0_10px_12px_color-mix(in_srgb,var(--color-ink)_12.549%,transparent)]"
					src={readWebsiteResourceUrlFn("flint-and-steel")}
					width="512"
					height="512"
					loading="lazy"
					alt=""
				/>
				<MobileVisitArtwork
					className="mobile-companions w-[78%] h-[78%] top-[-7%] right-[-2%]"
					hostRef={companions.hostRef}
					artwork={companions.artwork}
				/>
				<ArtworkImage
					className="w-[32%] h-[32%] bottom-[2%] left-[-4%] rotate-[-8deg] absolute object-contain drop-shadow-[0_10px_12px_color-mix(in_srgb,var(--color-ink)_12.549%,transparent)]"
					src={readWebsiteResourceUrlFn("firewood")}
					width="512"
					height="512"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="w-[45%] h-[45%] bottom-[-2%] left-[26%] absolute object-contain drop-shadow-[0_10px_12px_color-mix(in_srgb,var(--color-ink)_12.549%,transparent)]"
					src={readWebsiteResourceUrlFn("burning-campfire")}
					width="512"
					height="512"
					loading="lazy"
					alt=""
				/>
			</div>
		</section>
	);
}

function MobileCats() {
	const seenRef = useRef<HTMLDivElement>(null);
	const offscreenRef = useRef<HTMLDivElement>(null);
	const cats = useScrollArtworkController({
		initialSource: mobileCatSource,
		variants: mobileCatVariants,
		seenRef,
		offscreenRef,
	});
	const pose = match(cats.artwork.source)
		.with(mobileCatSource, () => "paired")
		.with(mobileShornCatSource, () => "shorn")
		.otherwise(() => "fighting");
	return (
		<div
			ref={cats.hostRef}
			className="mobile-why relative w-[min(100%,_520px)] h-[145px] grid place-items-center m-auto"
			data-ui="MobileCats"
			data-ui-cat-pose={pose}
		>
			<div
				ref={seenRef}
				className="mobile-cat-main drop-shadow-[0_8px_12px_color-mix(in_srgb,var(--color-ink)_31.373%,transparent)] absolute w-[27%] bottom-[-4px] z-[1] left-[-3%] aspect-square"
			>
				<ArtworkImage
					src={cats.artwork.source}
					width="640"
					height="640"
					loading="lazy"
					alt=""
					className="object-contain w-full h-full"
				/>
			</div>
			<h2 className="leading-[1.08] text-balance text-[clamp(52px,_15vw,_72px)] rotate-[-5deg] mt-[-24px] text-shadow-[2px_3px_0_var(--color-paper)]">
				<em className="block">
					<span data-nosnippet="">…why?</span>
				</em>
			</h2>
			{pose === "paired" && (
				<ArtworkImage
					className="mobile-cat-right drop-shadow-[0_8px_12px_color-mix(in_srgb,var(--color-ink)_31.373%,transparent)] absolute w-[27%] bottom-[-4px] z-[1] right-[-3%] aspect-square h-auto"
					src={mobileCatSource}
					width="640"
					height="640"
					loading="lazy"
					alt=""
				/>
			)}
			<div
				ref={offscreenRef}
				className="absolute inset-[-32px_-4%_-5px] pointer-events-none"
			/>
		</div>
	);
}

/** Mobile owns its layered image frame; the controller instance remains with each scene. */
function MobileVisitArtwork({
	hostRef,
	artwork,
	className,
	loading = "lazy",
	fetchPriority,
}: useScrollArtworkController.Output & {
	readonly className: string;
	readonly loading?: "eager" | "lazy";
	readonly fetchPriority?: "high";
}) {
	return (
		<div
			ref={hostRef}
			className={`absolute ${className}`}
			data-ui="MobileVisitArtwork"
		>
			{artwork.backgroundSource !== undefined && (
				<ArtworkImage
					src={artwork.backgroundSource}
					className="absolute inset-0 object-contain w-full h-full"
					data-ui-artwork="background"
					width="640"
					height="640"
					loading={loading}
					alt=""
				/>
			)}
			<ArtworkImage
				src={artwork.source}
				className="absolute inset-0 object-contain w-full h-full"
				data-ui-artwork="foreground"
				width="640"
				height="640"
				loading={loading}
				fetchPriority={fetchPriority}
				alt=""
			/>
		</div>
	);
}

function MobileDiscoveryChain() {
	return (
		<section
			className="py-[24px]"
			data-ui="MobileDiscoveries"
		>
			<ol className="grid grid-cols-4 gap-[12px] list-none my-0 p-0 max-w-[520px] mx-auto">
				{websiteDiscoverySlots.map((name) => {
					const item = websitePlayground.discoveries[name];
					return (
						<li
							key={name}
							className="text-center"
						>
							{item === undefined ? (
								<p
									data-ui="WebsiteBindingIssue"
									className="leading-[1.6]"
								>
									<span data-nosnippet="">
										{readWebsiteBindingIssueFn(websitePlayground, {
											kind: "discovery",
											slot: name,
										})}
									</span>
								</p>
							) : (
								<>
									<div
										className="drop-shadow-[0_8px_20px_color-mix(in_srgb,var(--color-portal-glow)_9.412%,transparent)] w-[min(100%,_210px)] aspect-square m-auto"
										style={{
											scale: item.artwork.scale,
										}}
									>
										<ItemArtwork
											className=" size-full"
											loading="lazy"
											sourceUrl={readWebsiteResourceUrlFn(
												item.artwork.default[0],
											)}
											compositeUrl={
												item.artwork.default[1] === undefined
													? undefined
													: readWebsiteResourceUrlFn(
															item.artwork.default[1],
														)
											}
										/>
									</div>
									<h3 className="text-[16px] font-semibold mt-[12px] mx-0 mb-0">
										{item.description}
									</h3>
								</>
							)}
						</li>
					);
				})}
			</ol>
		</section>
	);
}

function MobileExperience() {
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
					width="1400"
					height="820"
					loading="lazy"
					alt="The Jáchymov story on a real Serakki Board, with a silver town, mint and thaler."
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

function MobileAuthoring() {
	return (
		<section
			className="m-0 pt-[32px] px-[24px] pb-[28px] shadow-scene relative isolate bg-paper text-ink rounded-[52px_0_0_18px]"
			id="mobile-studio"
			data-ui="MobileAuthoring"
		>
			<h2 className="leading-[1.08] text-balance relative z-[1] text-[clamp(34px,9.5vw,48px)]">
				<span data-nosnippet="">
					Your world.<em className="block text-accent-paper">Your weird rules.</em>
				</span>
			</h2>
			<p className="mt-5 mb-0 text-[18px] text-muted-paper">
				{homeProductFacts.studio.context}
			</p>
			<figure
				className="my-6"
				data-ui="MobileStudioPreview"
			>
				<ArtworkImage
					className="w-full h-auto rounded-media border border-border-paper"
					src={readWebsiteImageSourceFn("mobile-studio-preview")}
					width="1280"
					height="820"
					loading="lazy"
					alt="Studio’s real item collection and authoring tools."
				/>
				<figcaption className="pt-3 text-[15px] text-muted-paper">
					The actual Studio. On a computer, try it live on this page.
				</figcaption>
			</figure>
			<div className="grid gap-[22px]">
				<article className="border-t-[2px] border-t-border-accent pt-[16px]">
					<h3 className="text-[23px] mb-[8px]">Invent it.</h3>
					<p className="text-[17px] text-muted-paper m-0 leading-[1.6]">
						{homeProductFacts.studio.invent}
					</p>
				</article>
				<article className="border-t-[2px] border-t-border-accent pt-[16px]">
					<h3 className="text-[23px] mb-[8px]">Play it.</h3>
					<p className="text-[17px] text-muted-paper m-0 leading-[1.6]">
						{homeProductFacts.studio.play}
					</p>
				</article>
				<article className="border-t-[2px] border-t-border-accent pt-[16px]">
					<h3 className="text-[23px] mb-[8px]">Pass it on.</h3>
					<p className="text-[17px] text-muted-paper m-0 leading-[1.6]">
						{homeProductFacts.studio.share}
					</p>
				</article>
			</div>
			<div className="mt-7 border-t border-border-paper pt-6">
				<h3 className="text-[23px]">{homeProductFacts.outlook.title}</h3>
				<p className="mb-0 text-[16px] text-muted-paper">
					{homeProductFacts.outlook.description}
				</p>
			</div>
		</section>
	);
}

function MobileAgents() {
	return (
		<section
			className="pt-[8px] px-[32px] pb-[58px]"
			id="mobile-agents"
			data-ui="MobileAgents"
		>
			<div className="mb-[36px] flex items-center gap-[12px]">
				<span className="h-px min-w-0 flex-1 bg-linear-to-r from-transparent to-accent/45" />
				<p className="m-0 shrink-0 text-[22px] font-medium italic text-accent">
					{homeProductFacts.agents.interlude}
				</p>
				<span className="h-px min-w-0 flex-1 bg-linear-to-l from-transparent to-accent/45" />
			</div>
			<h2 className="text-[clamp(34px,9.5vw,48px)] leading-[1.08] text-balance">
				{homeProductFacts.agents.title}
				<em className="block text-right mt-[8px]">
					<span data-nosnippet="">{homeProductFacts.agents.tagline}</span>
				</em>
			</h2>
			<p className="mt-5 text-[18px] text-paper">{homeProductFacts.agents.context}</p>
			<div className="mt-[32px]">
				<span className="block mb-[14px] text-[14px] leading-[1.4] font-semibold tracking-[0.08em] text-accent">
					01 / Create
				</span>
				<h3 className="text-[25px] mb-[14px]">
					Your idea.
					<br />A world with rules.
				</h3>
				<p className="text-paper text-[18px] m-0 leading-[1.6]">
					{homeProductFacts.agents.create}
				</p>
			</div>
			<div className="mobile-engine-scene relative w-[min(88%,_280px)] mt-[28px] mb-[36px] isolate aspect-square mx-auto">
				<ArtworkImage
					src={readWebsiteImageSourceFn("agent-gear")}
					width="640"
					height="640"
					loading="lazy"
					alt=""
					className="object-contain w-full h-full"
				/>
			</div>
			<div className="text-center">
				<span className="block mb-[14px] text-[14px] leading-[1.4] font-semibold tracking-[0.08em] text-accent">
					02 / Your agent plays
				</span>
				<a
					className="flex justify-center items-center gap-[14px] mb-[14px]"
					href={homeProductFacts.agents.example.href}
				>
					<img
						src={`${import.meta.env.BASE_URL}media/agents/openai-blossom-white.svg`}
						width="36"
						height="36"
						loading="lazy"
						alt=""
					/>
					<h3 className="m-0 text-[32px]">{homeProductFacts.agents.example.label}</h3>
				</a>
				<p className="text-paper text-[18px] m-0 leading-[1.6]">
					{homeProductFacts.agents.play}
				</p>
			</div>
			<div className="text-center mt-[36px]">
				<span className="block mb-[14px] text-[14px] leading-[1.4] font-semibold tracking-[0.08em] text-accent">
					03 / Inspect
				</span>
				<h3 className="text-[25px] mb-[14px]">See it. Make it better.</h3>
				<p className="text-paper text-[18px] m-0 leading-[1.6]">
					{homeProductFacts.agents.inspect}
				</p>
			</div>
		</section>
	);
}
