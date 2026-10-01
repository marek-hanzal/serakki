import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { desktopMediaQuery } from "../../viewport/ui/useDesktopViewport";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { useCallback, useState } from "react";
import { BoardDemo } from "../../board-demo/ui/BoardDemo";
import { ProductionDemo } from "../../production-demo/ui/ProductionDemo";
import { EditorDemo } from "../../editor-demo/ui/EditorDemo";
import "../style/home.css";
import { Hero } from "./Hero";
import { MakingBear } from "./MakingBear";
import { EdgeEasterEggPool } from "./EdgeEasterEggPool";
import { wolfChaseAnimation } from "./WolfChase";
import { ghostPumpkinAnimation } from "./GhostPumpkin";
import { bearBeehiveAnimation } from "./BearBeehive";
import { livestockAnimation } from "./LivestockParade";
import { ScrollArtwork } from "../../scroll-artwork/ui/ScrollArtwork";

const curiosityPool = [
	bearBeehiveAnimation,
] satisfies EdgeEasterEggPool.Props["animations"];
const makingPool = [
	ghostPumpkinAnimation,
] satisfies EdgeEasterEggPool.Props["animations"];
const authoringPool = [
	wolfChaseAnimation,
] satisfies EdgeEasterEggPool.Props["animations"];

const arrivalPool = [
	livestockAnimation,
] satisfies EdgeEasterEggPool.Props["animations"];

const companionVariants = [
	{
		source: "/media/world/well-fed-beagle.png",
	},
	{
		source: "/media/world/beagle.png",
		backgroundSource: "/media/world/bio-waste.png",
	},
];

export function Home() {
	const [bearHealed, setBearHealed] = useState(false);
	const healBearFn = useCallback(() => setBearHealed(true), []);
	const resetBearFn = useCallback(() => setBearHealed(false), []);
	return (
		<div
			className="home"
			data-ui="Home"
		>
			<Hero />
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
					<h2>
						One small idea.
						<br />
						<em>Then another.</em>
					</h2>
					<p>
						Some things work just as you’d expect. Some take imagination. And sometimes
						your brilliant idea leaves a mess on the scissors.
					</p>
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
					<h2>
						What if an idea
						<br />
						<em>got a day job?</em>
					</h2>
					<p>
						Trees become timber. Plans become workshops. One useful thing makes the next
						one possible. Before you know it, your world has a rhythm of its own.
					</p>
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
					<h2>
						What if the world
						<br />
						<em>worked your way?</em>
					</h2>
					<p>
						Change what happens when things meet. Invent a creature, a recipe, a
						wonderfully unreasonable economy. The Editor comes with Serakki — the same
						world is yours to play with, pull apart and make into something new.
					</p>
					<a
						className="text-link"
						href="/editor/"
					>
						Make your own kind of world ↗
					</a>
				</div>
				<figure className="authoring-screen">
					<Hydrate when={media(desktopMediaQuery)}>
						<EditorDemo />
					</Hydrate>
					<figcaption>Your idea. Your rules. An actual game to try them in.</figcaption>
				</figure>
				<div
					className="authoring-agent"
					id="agents"
				>
					<a
						className="authoring-agent-mark"
						href="https://chatgpt.com/"
					>
						<img
							src="/media/agents/openai-blossom-white.svg"
							width="80"
							height="80"
							loading="lazy"
							alt="ChatGPT by OpenAI"
						/>
					</a>
					<p>
						What if you had a second pair of hands? Connect ChatGPT through the Editor’s
						MCP connection. Describe an idea, build it together, then see what it
						actually does.{" "}
						<a
							className="text-link"
							href="/agents/"
						>
							Bring your agent ↗
						</a>
					</p>
				</div>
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
					<h2>
						What if you
						<br />
						<em>stayed a while?</em>
					</h2>
					<p>
						No rush. Play offline, keep your progress, pick up where you left off.
						Serakki is free to play during the playtest, ahead of Steam Early Access.
					</p>
					<a
						className="button"
						href="/download/"
					>
						Download &amp; wander <span>↗</span>
					</a>
					<p className="arrival-platforms">Mac, Windows &amp; Linux</p>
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
