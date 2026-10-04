import {
	readWebsiteDiscoveryFn,
	websiteDiscoverySlots,
} from "../../playground/fn/readWebsiteDiscoveryFn";
import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import {
	readWebsiteImageSourceFn,
	readWebsiteResourceUrlFn,
	websitePlayground,
} from "../../playground/config/websitePlayground";
import { readWebsiteBindingIssueFn } from "../../playground/fn/readWebsiteBindingIssueFn";
import { useDesktopViewport } from "../../viewport/ui/useDesktopViewport";
import { homeProductFacts } from "../config/homeProductFacts";
import { MobileBear } from "./MobileBear";
import { MobileExperienceCharacter } from "./MobileExperienceCharacter";
import { useScrollArtworkController } from "../../scroll-artwork/ui/useScrollArtworkController";
import { companionVariants, heroVariants } from "../config/homeArtwork";
import { useRef } from "react";
import { match } from "ts-pattern";
import { Cog } from "lucide-react";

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

// These native image hints follow the existing capped frames in mobile-home.css.
const mobileArtworkSizes = {
	portal: "min(calc(94vw - 37.6px), 489px)",
	camp: "min(calc(46vw - 18.4px), 239px)",
	detail: "min(calc(24vw - 9.6px), 125px)",
	cats: "min(calc(33vw - 13.2px), 172px)",
	companions: "min(calc(78vw - 37.44px), 328px)",
};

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
			className="home-mobile"
			data-ui="MobileHome"
		>
			<MobileHero />
			<MobileCuriosity />
			<MobileDiscoveryChain />
			<MobileExperience />
			<section
				className="mobile-making"
				data-ui="MobileMaking"
			>
				<h2>
					<span data-nosnippet="">
						Cute on the surface…<em>…dark secrets underneath.</em>
					</span>
				</h2>
				<div className="mobile-bear-scene">
					<MobileBear />
					<ArtworkImage
						className="mobile-healing-kit"
						src={readWebsiteResourceUrlFn("healing-kit")}
						width="512"
						height="512"
						loading="lazy"
						alt=""
					/>
				</div>
			</section>
			<MobileAuthoring />
			<MobileAgents />
			<section
				className="mobile-farewell mobile-paper"
				data-ui="MobileFarewell"
			>
				<ArtworkImage
					className="mobile-farewell-camp"
					src={readWebsiteImageSourceFn("world-lit-base-camp")}
					width="1024"
					height="1024"
					loading="lazy"
					alt=""
				/>
				<h2>
					<span data-nosnippet="">
						Your journey starts<em>on your computer.</em>
					</span>
				</h2>
				<p>
					Open serakki.dev on Mac, Windows or Linux.{" "}
					<span data-nosnippet="">Your first adventure is waiting.</span>
				</p>
			</section>
		</div>
	);
}

function MobileHero() {
	const portal = useScrollArtworkController({
		initialSource: readWebsiteImageSourceFn("world-forest-portal"),
		variants: heroVariants.portal,
		mobileSizes: mobileArtworkSizes.portal,
	});
	const camp = useScrollArtworkController({
		initialSource: readWebsiteImageSourceFn("world-base-camp"),
		variants: heroVariants.camp,
		mobileSizes: mobileArtworkSizes.camp,
	});
	const detail = useScrollArtworkController({
		initialSource: readWebsiteImageSourceFn("world-packed-tent"),
		variants: heroVariants.detail,
		mobileSizes: mobileArtworkSizes.detail,
	});
	return (
		<section
			className="mobile-hero"
			data-ui="MobileHero"
		>
			<h1 className="mobile-heading">
				<a
					className="wordmark mobile-brand"
					href="/"
				>
					Serakki<span data-nosnippet="">✦</span>
				</a>
				<span className="mobile-play-actions">
					{homeProductFacts.playActions.map((action) => (
						<span key={action}>{action}</span>
					))}
				</span>
			</h1>
			<div className="mobile-hero-scene">
				<MobileVisitArtwork
					className="mobile-hero-portal"
					{...portal}
					mobileSizes={mobileArtworkSizes.portal}
					loading="eager"
					fetchPriority="high"
				/>
				<MobileVisitArtwork
					className="mobile-hero-camp"
					{...camp}
					mobileSizes={mobileArtworkSizes.camp}
					loading="eager"
				/>
				<MobileVisitArtwork
					className="mobile-hero-detail"
					{...detail}
					mobileSizes={mobileArtworkSizes.detail}
					loading="eager"
				/>
				<div
					className="mobile-hero-question"
					data-nosnippet=""
				>
					<span>What…</span>
					<em>…if?</em>
				</div>
			</div>
			<div
				className="mobile-mini mobile-paper"
				data-ui="MobileMini"
			>
				<div className="mobile-mini-atmosphere">
					<ArtworkImage
						src={readWebsiteImageSourceFn("world-packed-tent")}
						width="640"
						height="640"
						loading="lazy"
						alt=""
					/>
				</div>
				<div className="mobile-mini-heading">
					<h2>Serakki Mini</h2>
					<span className="mobile-free">Free to play</span>
				</div>
				<div className="mobile-mini-invitation">
					<p className="mobile-computer-note">
						<span data-nosnippet="">
							Yep, you can download it.
							<strong>
								On your
								<br />
								computer.
							</strong>
						</span>
					</p>
					<svg
						className="mobile-mini-computer"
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
						<path
							d="M55 26L61 40L75 46L61 52L55 66L49 52L35 46L49 40Z"
							fill="var(--color-portal-glow)"
						/>
						<path
							d="M104 0L108 10L118 14L108 18L104 28L100 18L90 14L100 10Z"
							fill="var(--color-accent-paper)"
						/>
					</svg>
				</div>
				<ul className="mobile-mini-platforms">
					<li>
						<span>⌘</span> Mac
					</li>
					<li>
						<span>⊞</span> Windows
					</li>
					<li>
						<svg viewBox="0 0 24 24">
							<use href="/media/icons/linux.svg#linux" />
						</svg>
						Linux
					</li>
				</ul>
				<p className="mobile-mini-boundary">{homeProductFacts.miniBoundary}</p>
			</div>
			<MobileCats />
		</section>
	);
}

function MobileCuriosity() {
	const companions = useScrollArtworkController({
		initialSource: readWebsiteImageSourceFn("world-puppy-with-fawn"),
		variants: companionVariants,
		mobileSizes: mobileArtworkSizes.companions,
	});
	return (
		<section
			className="mobile-curiosity mobile-paper"
			id="mobile-game"
			data-ui="MobileCuriosity"
		>
			<h2>
				<span data-nosnippet="">
					Follow a hunch.<em>Make a mess.</em>
				</span>
			</h2>
			<p className="mobile-story-copy">
				<span data-nosnippet="">
					Ordinary things.
					<br />
					Unexpected combinations.
				</span>
			</p>
			<div className="mobile-curiosity-scene">
				<ArtworkImage
					className="mobile-curiosity-spark"
					src={readWebsiteResourceUrlFn("flint-and-steel")}
					width="512"
					height="512"
					loading="lazy"
					alt=""
				/>
				<MobileVisitArtwork
					className="mobile-companions"
					{...companions}
					mobileSizes={mobileArtworkSizes.companions}
				/>
				<ArtworkImage
					className="mobile-curiosity-firewood"
					src={readWebsiteResourceUrlFn("firewood")}
					width="512"
					height="512"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="mobile-curiosity-fire"
					src={readWebsiteResourceUrlFn("burning-campfire")}
					width="512"
					height="512"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="mobile-curiosity-paper"
					src={readWebsiteResourceUrlFn("paper")}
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
		mobileSizes: mobileArtworkSizes.cats,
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
			className="mobile-why"
			data-ui="MobileCats"
			data-ui-cat-pose={pose}
		>
			<div
				ref={seenRef}
				className="mobile-cat-main"
			>
				<ArtworkImage
					src={cats.artwork.source}
					mobileSizes={mobileArtworkSizes.cats}
					width="640"
					height="640"
					loading="lazy"
					alt=""
				/>
			</div>
			<h2>
				<em>
					<span data-nosnippet="">…why?</span>
				</em>
			</h2>
			{pose === "paired" && (
				<ArtworkImage
					className="mobile-cat-right"
					src={mobileCatSource}
					mobileSizes="min(calc(27vw - 10.8px), 141px)"
					width="640"
					height="640"
					loading="lazy"
					alt=""
				/>
			)}
			<div
				ref={offscreenRef}
				className="mobile-cat-boundary"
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
	mobileSizes,
}: useScrollArtworkController.Output & {
	readonly className: string;
	readonly loading?: "eager" | "lazy";
	readonly fetchPriority?: "high";
	readonly mobileSizes: string;
}) {
	return (
		<div
			ref={hostRef}
			className={`mobile-visit-artwork ${className}`}
			data-ui="MobileVisitArtwork"
		>
			{artwork.backgroundSource !== undefined && (
				<ArtworkImage
					src={artwork.backgroundSource}
					mobileSizes={mobileSizes}
					data-ui-artwork="background"
					width="640"
					height="640"
					loading={loading}
					alt=""
				/>
			)}
			<ArtworkImage
				src={artwork.source}
				mobileSizes={mobileSizes}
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
			className="mobile-discoveries"
			data-ui="MobileDiscoveries"
		>
			<ol>
				{websiteDiscoverySlots.map((name, slot) => {
					const item = readWebsiteDiscoveryFn(websitePlayground.config, name);
					return (
						<li key={name}>
							{item === undefined ? (
								<p data-ui="WebsiteBindingIssue">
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
										className="mobile-discovery-art"
										style={{
											scale: item.artwork.scale,
										}}
									>
										<ItemArtwork
											className="size-full"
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
									<h3>
										<span>0{slot + 1}</span>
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
			className="mobile-experience"
			id="mobile-serakki"
			data-ui="MobileExperience"
		>
			<div className="mobile-experience-atmosphere">
				<ArtworkImage
					src={readWebsiteImageSourceFn("world-industrial-portal")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
			</div>
			<MobileExperienceCharacter />
			<p className="mobile-eyebrow">The full game</p>
			<h2>
				Serakki.
				<em>
					<span data-nosnippet="">Go all in.</span>
				</em>
			</h2>
			<p className="mobile-experience-lead">
				{homeProductFacts.experienceDescription.map((part) =>
					typeof part === "string" ? part : <em key={part.emphasis}>{part.emphasis}</em>,
				)}
			</p>
			<ul className="mobile-experience-features">
				{mobileExperienceFeatures.map((feature) => (
					<li key={feature.title}>
						<ArtworkImage
							src={feature.source}
							mobileSizes="64px"
							width="384"
							height="384"
							loading="lazy"
							alt=""
						/>
						<div>
							<h3>{feature.title}</h3>
							<p>{feature.description}</p>
						</div>
					</li>
				))}
			</ul>
			<div className="mobile-steam">
				<div className="mobile-steam-development">
					<div className="mobile-steam-gears">
						<Cog strokeWidth={1.4} />
						<Cog strokeWidth={1.4} />
					</div>
					<span>In development</span>
				</div>
				<strong>{homeProductFacts.experienceSteam}</strong>
			</div>
		</section>
	);
}

function MobileAuthoring() {
	return (
		<section
			className="mobile-authoring mobile-paper"
			id="mobile-editor"
			data-ui="MobileAuthoring"
		>
			<h2>
				<span data-nosnippet="">
					Your world.<em>Your weird rules.</em>
				</span>
			</h2>
			<div className="mobile-workshop-scene">
				<ArtworkImage
					className="mobile-workshop"
					src={readWebsiteImageSourceFn("world-workshop-portal")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="mobile-flying-pig"
					src={readWebsiteImageSourceFn("world-flying-pig")}
					mobileSizes="min(calc(49vw - 23.52px), 177px)"
					width="640"
					height="640"
					loading="lazy"
					alt=""
				/>
			</div>
			<div className="mobile-editor-steps">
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
	);
}

function MobileAgents() {
	return (
		<section
			className="mobile-agents"
			id="mobile-agents"
			data-ui="MobileAgents"
		>
			<h2>
				{homeProductFacts.agents.title}
				<em>
					<span data-nosnippet="">Let it play.</span>
				</em>
			</h2>
			<div className="mobile-agent-create">
				<span className="mobile-step">01 / Create</span>
				<h3>
					Your idea.
					<br />A world with rules.
				</h3>
				<p>{homeProductFacts.agents.create}</p>
			</div>
			<div className="mobile-engine-scene">
				<ArtworkImage
					src={readWebsiteImageSourceFn("agent-gear")}
					mobileSizes="min(calc(88vw - 56.32px), 280px)"
					width="640"
					height="640"
					loading="lazy"
					alt=""
				/>
			</div>
			<div className="mobile-agent-play">
				<span className="mobile-step">02 / Your agent plays</span>
				<a
					className="mobile-chatgpt"
					href="https://chatgpt.com/"
				>
					<img
						src="/media/agents/openai-blossom-white.svg"
						width="36"
						height="36"
						loading="lazy"
						alt=""
					/>
					<h3>ChatGPT</h3>
				</a>
				<p>{homeProductFacts.agents.play}</p>
			</div>
			<div className="mobile-agent-inspect">
				<span className="mobile-step">03 / Inspect</span>
				<h3>See it. Make it better.</h3>
				<p>{homeProductFacts.agents.inspect}</p>
			</div>
		</section>
	);
}
