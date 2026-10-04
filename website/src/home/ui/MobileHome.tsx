import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { useDesktopViewport } from "../../viewport/ui/useDesktopViewport";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { DownloadWorld } from "../../download/ui/DownloadWorld";
import { ScrollArtwork } from "../../scroll-artwork/ui/ScrollArtwork";
import { companionVariants } from "../config/homeArtwork";
import { HeroInvitation } from "./HeroInvitation";
import { HeroWorld } from "./HeroWorld";
import { MakingBear } from "./MakingBear";
import { homeProductFacts } from "../config/homeProductFacts";

/** Mobile owns its reading order and illustration frames; it never composes application demos. */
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
			<section
				className="mobile-hero"
				data-ui="MobileHero"
			>
				<div className="hero-invitation">
					<HeroInvitation />
					<p className="hero-description">
						A cozy offline game for curious minds. Combine things. See what happens.
					</p>
					<div className="hero-actions">
						<a
							className="button"
							href="#mobile-game"
						>
							Explore Serakki <span>↓</span>
						</a>
					</div>
				</div>
				<HeroWorld />
			</section>
			<section
				className="mobile-curiosity"
				id="mobile-game"
				data-ui="MobileCuriosity"
			>
				<ArtworkImage
					className="mobile-sunflowers"
					src={readWebsiteImageSourceFn("world-sunflowers")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<div
					className="mobile-story"
					id="mobile-gameplay"
				>
					<h2>
						Put things together.
						<br />
						<em>See what happens.</em>
					</h2>
					<p>
						A spark, a sheet of paper, an idea. Some things work as you expect. Others
						have a surprise in store.
					</p>
				</div>
				<ScrollArtwork
					className="mobile-companions"
					initialSource={readWebsiteImageSourceFn("world-puppy-with-fawn")}
					variants={companionVariants}
				/>
			</section>
			<section
				className="mobile-making"
				data-ui="MobileMaking"
			>
				<div className="mobile-story">
					<h2>
						One idea grows.
						<br />
						<em>A world follows.</em>
					</h2>
					<p>
						Trees become timber. Plans become workshops. Each recipe opens up something
						new — and things can get wonderfully strange.
					</p>
				</div>
				<div className="mobile-habitat">
					<ArtworkImage
						className="mobile-house"
						src={readWebsiteImageSourceFn("world-house")}
						width="1254"
						height="1254"
						loading="lazy"
						alt="A pink-roofed home."
					/>
					<MakingBear healed={false} />
				</div>
			</section>
			<section
				className="mobile-authoring"
				id="mobile-editor"
				data-ui="MobileAuthoring"
			>
				<div className="mobile-story">
					<h2>
						What if the world
						<br />
						<em>worked your way?</em>
					</h2>
					<p>
						Invent a creature. Change a recipe. Give your world a gloriously
						unreasonable economy. The full game includes the Editor.
					</p>
				</div>
				<div className="mobile-workshop-scene">
					<ArtworkImage
						className="mobile-workshop"
						src={readWebsiteImageSourceFn("world-workshop-portal")}
						width="1254"
						height="1254"
						loading="lazy"
						alt="A glowing portal into your own workshop."
					/>
					<ArtworkImage
						className="mobile-flying-pig"
						src={readWebsiteImageSourceFn("world-flying-pig")}
						width="1254"
						height="1254"
						loading="lazy"
						alt=""
					/>
				</div>
				<div
					className="mobile-agent"
					id="mobile-agents"
				>
					<img
						src="/media/agents/openai-blossom-white.svg"
						width="48"
						height="48"
						loading="lazy"
						alt="ChatGPT by OpenAI"
					/>
					<p>
						Bring company. Connect ChatGPT to the Editor, describe an idea and build it
						together.
					</p>
					<a
						className="text-link"
						href="https://chatgpt.com/"
					>
						Meet ChatGPT ↗
					</a>
				</div>
			</section>
			<section
				className="mobile-arrival"
				id="mobile-download"
				data-ui="MobileArrival"
			>
				<div className="mobile-story">
					<h2>
						Serakki Mini
						<br />
						<em>is available.</em>
					</h2>
					<p>A free, compact Serakki experience. {homeProductFacts.miniBoundary}</p>
				</div>
				<DownloadWorld />
				<p className="mobile-mini-note">Available for desktop: Mac, Windows &amp; Linux.</p>
			</section>
		</div>
	);
}
