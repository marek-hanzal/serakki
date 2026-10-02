import { useDesktopViewport } from "../../viewport/ui/useDesktopViewport";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { useAmbientArtworkMotion } from "../../artwork/ui/useAmbientArtworkMotion";
import { DownloadWorld } from "../../download/ui/DownloadWorld";
import { ScrollArtwork } from "../../scroll-artwork/ui/ScrollArtwork";
import { companionVariants } from "../config/homeArtwork";
import { HeroInvitation } from "./HeroInvitation";
import { HeroWorld } from "./HeroWorld";
import { MakingBear } from "./MakingBear";
import { EdgeEasterEggPool } from "./EdgeEasterEggPool";
import { curiosityPool, makingPool, authoringPool, arrivalPool } from "./homeAnimationPools";

/** Mobile owns its reading order and illustration frames; it never composes application demos. */
export function MobileHome() {
	const desktop = useDesktopViewport();
	return desktop ? null : <MobileHomeContent />;
}

function MobileHomeContent() {
	const ambientRef = useAmbientArtworkMotion(".hero-cow, .mobile-companions, .mobile-flying-pig");
	return (
		<div
			ref={ambientRef}
			className="home-mobile"
			data-ui="MobileHome"
		>
			<section
				className="mobile-hero"
				data-ui="MobileHero"
			>
				<div className="hero-invitation">
					<HeroInvitation>
						<a
							className="button"
							href="#mobile-game"
						>
							Explore Serakki <span>↓</span>
						</a>
					</HeroInvitation>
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
					src="/media/world/sunflowers.webp"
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
					initialSource="/media/world/puppy-with-fawn.webp"
					variants={companionVariants}
				/>
				<EdgeEasterEggPool
					row="curiosity"
					animations={curiosityPool}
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
						src="/media/world/house.webp"
						width="1254"
						height="1254"
						loading="lazy"
						alt="A pink-roofed home."
					/>
					<MakingBear healed={false} />
				</div>
				<EdgeEasterEggPool
					row="making"
					animations={makingPool}
				/>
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
						src="/media/world/workshop-portal.webp"
						width="1254"
						height="1254"
						loading="lazy"
						alt="A glowing portal into your own workshop."
					/>
					<ArtworkImage
						className="mobile-flying-pig"
						src="/media/world/flying-pig.webp"
						width="1254"
						height="1254"
						loading="lazy"
						alt=""
					/>
				</div>
				<a
					className="text-link"
					href="/editor/"
				>
					Make your own kind of world ↗
				</a>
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
						href="/agents/"
					>
						Bring your agent ↗
					</a>
				</div>
				<EdgeEasterEggPool
					row="authoring"
					animations={authoringPool}
				/>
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
					<p>
						A compact sandbox to explore, and a free player for community games. The
						full game adds the original Serakki Experience and the Editor to make your
						own worlds.
					</p>
					<a
						className="text-link"
						href="/game/#editions"
					>
						Discover Mini and the full game ↗
					</a>
				</div>
				<DownloadWorld />
				<p className="mobile-mini-note">Available for desktop: Mac, Windows &amp; Linux.</p>
				<EdgeEasterEggPool
					row="arrival"
					animations={arrivalPool}
					repeatWhileVisible
				/>
			</section>
		</div>
	);
}
