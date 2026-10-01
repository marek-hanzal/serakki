import "../style/artwork-motion.css";
import { HomeStory } from "./HomeStory";
import { DownloadInvitation } from "./DownloadInvitation";
import { AgentInvitation } from "./AgentInvitation";
import { companionVariants } from "../config/homeArtwork";
import { curiosityPool, makingPool, authoringPool, arrivalPool } from "./homeAnimationPools";
import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { desktopMediaQuery } from "../../viewport/ui/useDesktopViewport";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { useCallback, useState } from "react";
import { BoardDemo } from "../../board-demo/ui/BoardDemo";
import { ProductionDemo } from "../../production-demo/ui/ProductionDemo";
import { EditorDemo } from "../../editor-demo/ui/EditorDemo";
import "../style/desktop-home.css";
import { DesktopHero } from "./DesktopHero";
import { MakingBear } from "./MakingBear";
import { EdgeEasterEggPool } from "./EdgeEasterEggPool";
import { ScrollArtwork } from "../../scroll-artwork/ui/ScrollArtwork";

export function DesktopHome() {
	const [bearHealed, setBearHealed] = useState(false);
	const healBearFn = useCallback(() => setBearHealed(true), []);
	const resetBearFn = useCallback(() => setBearHealed(false), []);
	return (
		<div
			className="home-desktop"
			data-ui="DesktopHome"
		>
			<DesktopHero />
			<section
				className="home-curiosity"
				id="game"
				data-ui="HomeCuriosity"
				onWheelCapture={(event) => {
					// The canonical camera consumes wheel input; this landing keeps native page scrolling.
					event.stopPropagation();
				}}
			>
				<ArtworkImage
					className="curiosity-sunflowers"
					src="/media/world/sunflowers.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="curiosity-crystal"
					src="/media/world/amethyst.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<ScrollArtwork
					className="curiosity-companions"
					initialSource="/media/world/puppy-with-fawn.png"
					variants={companionVariants}
				/>

				<div className="curiosity-thought">
					<HomeStory story="curiosity" />
				</div>
				<div
					className="curiosity-fire"
					id="gameplay"
				>
					<Hydrate when={media(desktopMediaQuery)}>
						<BoardDemo
							demo="campfire"
							poster="/media/board-demo/poster.webp"
							alt="Firewood, flint and steel, paper and an extinguished campfire, ready to experiment with."
						/>
					</Hydrate>
				</div>
				<p className="curiosity-aside">
					A spark becomes a fire.
					<br />A sheet becomes ash.
					<br />
					<span>A thought becomes “oh.”</span>
				</p>
				<div className="curiosity-tools">
					<Hydrate when={media(desktopMediaQuery)}>
						<BoardDemo
							demo="tools"
							poster="/media/board-demo/tools-poster.webp"
							alt="Scissors beside a dirty brush and fresh bristles."
						/>
					</Hydrate>
				</div>
				<EdgeEasterEggPool
					row="curiosity"
					animations={curiosityPool}
				/>
			</section>
			<section
				className="home-making"
				data-ui="HomeMaking"
			>
				<MakingBear healed={bearHealed} />
				<ArtworkImage
					className="making-house"
					src="/media/world/house.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt="A pink-roofed home growing out of a good idea."
				/>
				<div className="making-thought">
					<HomeStory story="making" />
				</div>
				<div className="making-workbench">
					<Hydrate when={media(desktopMediaQuery)}>
						<ProductionDemo
							showPreview={false}
							healing
							onCureFn={healBearFn}
							onRestartFn={resetBearFn}
						/>
					</Hydrate>
				</div>
				<EdgeEasterEggPool
					row="making"
					animations={makingPool}
				/>
			</section>
			<section
				className="home-authoring"
				id="editor"
				data-ui="HomeAuthoring"
			>
				<ArtworkImage
					className="authoring-portal"
					src="/media/world/workshop-portal.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt="A portal to a workshop full of possibilities."
				/>
				<ArtworkImage
					className="authoring-flying-pig"
					src="/media/world/flying-pig.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<div className="authoring-thought">
					<HomeStory story="authoring" />
				</div>
				<figure className="authoring-screen">
					<Hydrate when={media(desktopMediaQuery)}>
						<EditorDemo />
					</Hydrate>
					<figcaption>Your idea. Your rules. An actual game to try them in.</figcaption>
				</figure>
				<AgentInvitation />
				<EdgeEasterEggPool
					row="authoring"
					animations={authoringPool}
				/>
			</section>
			<section
				className="home-arrival"
				id="download"
				data-ui="HomeArrival"
			>
				<ArtworkImage
					className="arrival-flowers"
					src="/media/world/sunflowers.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="arrival-tree"
					src="/media/world/tree.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="arrival-portal"
					src="/media/world/homeland-portal.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt="A glowing portal waiting to take you home."
				/>
				<div className="arrival-thought">
					<HomeStory story="arrival">
						<DownloadInvitation />
					</HomeStory>
				</div>
				<EdgeEasterEggPool
					row="arrival"
					animations={arrivalPool}
					repeatWhileVisible
				/>
			</section>
		</div>
	);
}
