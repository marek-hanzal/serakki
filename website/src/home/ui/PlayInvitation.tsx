import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { BoardDemo } from "../../board-demo/ui/BoardDemo";
import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { ScrollArtwork } from "../../scroll-artwork/ui/ScrollArtwork";
import { desktopMediaQuery } from "../../viewport/ui/useDesktopViewport";
import { companionVariants } from "../config/homeArtwork";
import { curiosityPool } from "./homeAnimationPools";
import { EdgeEasterEggPool } from "./EdgeEasterEggPool";
import { HomeStory } from "./HomeStory";

export function PlayInvitation() {
	return (
		<section
			className="home-curiosity"
			id="game"
			data-ui="PlayInvitation"
		>
			<ArtworkImage
				className="curiosity-sunflowers"
				src={readWebsiteImageSourceFn("world-sunflowers")}
				width="1254"
				height="1254"
				loading="lazy"
				alt=""
			/>
			<ArtworkImage
				className="curiosity-crystal"
				src={readWebsiteImageSourceFn("world-amethyst")}
				width="1254"
				height="1254"
				loading="lazy"
				alt=""
			/>
			<div className="curiosity-introduction">
				<div className="curiosity-thought">
					<HomeStory story="curiosity" />
				</div>
				<p className="curiosity-invitation">
					Pick something up.
					<br />
					Drop it onto something else.
					<span>Go on. This is the game.</span>
				</p>
			</div>
			<div className="curiosity-playground">
				<div className="curiosity-first">
					<p className="curiosity-board-label">
						<span>01</span> Follow your hunch.
					</p>
					<Hydrate when={media(desktopMediaQuery)}>
						<BoardDemo demo="home-01" />
					</Hydrate>
				</div>
				<div className="curiosity-friends">
					<ScrollArtwork
						className="curiosity-companions"
						initialSource={readWebsiteImageSourceFn("world-puppy-with-fawn")}
						variants={companionVariants}
					/>
				</div>
				<svg
					className="curiosity-trail"
					viewBox="0 0 1120 680"
					fill="none"
				>
					<path d="M180 530 C285 660 515 650 660 550" />
					<path d="M632 550 L660 550 L652 578" />
				</svg>
				<p className="curiosity-whisper">That’s how stories start.</p>
				<div className="curiosity-second">
					<p className="curiosity-board-label">
						<span>02</span> Try another one.
					</p>
					<Hydrate when={media(desktopMediaQuery)}>
						<BoardDemo demo="home-02" />
					</Hydrate>
				</div>
			</div>
			<EdgeEasterEggPool
				row="curiosity"
				animations={curiosityPool}
			/>
		</section>
	);
}
