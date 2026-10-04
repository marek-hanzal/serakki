import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { BoardDemo } from "../../board-demo/ui/BoardDemo";
import {
	readWebsiteImageSourceFn,
	readWebsiteResourceUrlFn,
} from "../../playground/config/websitePlayground";
import { ScrollArtwork } from "../../scroll-artwork/ui/ScrollArtwork";
import { desktopMediaQuery } from "../../viewport/ui/useDesktopViewport";
import { buildingVariants, companionVariants, cropVariants } from "../config/homeArtwork";
import { SceneEdges } from "./SceneEdges";
import { HomeStory } from "./HomeStory";
import { useRef } from "react";

export function PlayInvitation() {
	const cropSeenRef = useRef<HTMLDivElement>(null);
	return (
		<section
			className="home-curiosity"
			id="game"
			data-ui="PlayInvitation"
		>
			<SceneEdges
				rightIllustration={
					<ScrollArtwork
						className="scene-edge-changing"
						initialSource={readWebsiteImageSourceFn("world-house")}
						variants={buildingVariants}
						repeatRandomly
					/>
				}
				leftIllustration={
					<ScrollArtwork
						className="scene-edge-changing"
						initialSource={readWebsiteImageSourceFn("world-corn")}
						variants={cropVariants}
						repeatRandomly
						seenRef={cropSeenRef}
					/>
				}
			/>
			<div
				className="curiosity-crop-visit"
				ref={cropSeenRef}
			/>
			<div className="curiosity-introduction">
				<div className="curiosity-thought">
					<HomeStory story="curiosity" />
				</div>
				<p className="curiosity-invitation">
					Pick something up.
					<br />
					Drop it onto something else.
				</p>
			</div>
			<div className="curiosity-playground">
				<svg
					className="curiosity-sketches"
					viewBox="0 0 1120 620"
					fill="none"
				>
					<g className="curiosity-sketch-sparks">
						<path d="M23 8L28 22L42 27L28 32L23 47L18 32L4 27L18 22Z" />
						<path d="M522 -64L533 -49M552 -76L551 -55M576 -63L564 -49" />
						<path d="M592 324L596 334L607 338L596 342L592 354L588 342L577 338L588 334Z" />
						<path d="M567 368L562 379M611 366L620 374" />
						<circle
							cx="557"
							cy="340"
							r="3"
						/>
						<circle
							cx="625"
							cy="320"
							r="2"
						/>
						<path d="M74 548C64 568 71 584 95 585M85 573L95 585L79 592" />
					</g>
					<g className="curiosity-sketch-paws">
						{[
							"translate(897 76) rotate(-24)",
							"translate(979 134) rotate(18)",
						].map((transform) => (
							<g
								key={transform}
								transform={transform}
							>
								<path d="M6 15C9 9 16 9 19 15L23 22C25 29 18 31 13 27C7 31 0 29 2 23Z" />
								<ellipse
									cx="1"
									cy="12"
									rx="3"
									ry="4"
								/>
								<ellipse
									cx="8"
									cy="4"
									rx="3"
									ry="4"
								/>
								<ellipse
									cx="18"
									cy="4"
									rx="3"
									ry="4"
								/>
								<ellipse
									cx="25"
									cy="12"
									rx="3"
									ry="4"
								/>
							</g>
						))}
					</g>
				</svg>
				<ArtworkImage
					className="curiosity-paper"
					src={readWebsiteResourceUrlFn("paper")}
					width="512"
					height="512"
					loading="lazy"
					alt=""
				/>
				<div className="curiosity-camp">
					<ArtworkImage
						className="curiosity-firewood"
						src={readWebsiteResourceUrlFn("firewood")}
						width="512"
						height="512"
						loading="lazy"
						alt=""
					/>
					<ArtworkImage
						className="curiosity-campfire"
						src={readWebsiteResourceUrlFn("burning-campfire")}
						width="512"
						height="512"
						loading="lazy"
						alt=""
					/>
					<ArtworkImage
						className="curiosity-lantern"
						src={readWebsiteImageSourceFn("world-lantern")}
						width="640"
						height="640"
						loading="lazy"
						alt=""
					/>
				</div>
				<div className="curiosity-first">
					<div
						className="curiosity-board-label"
						data-nosnippet=""
					>
						<span>01</span> Your first move.
					</div>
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
				<div className="curiosity-second">
					<div
						className="curiosity-board-label"
						data-nosnippet=""
					>
						<span>02</span> Another possibility.
					</div>
					<Hydrate when={media(desktopMediaQuery)}>
						<BoardDemo demo="home-02" />
					</Hydrate>
				</div>
			</div>
		</section>
	);
}
