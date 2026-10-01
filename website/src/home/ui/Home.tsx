import { useCallback, useMemo, useRef, useState } from "react";
import { BoardDemo } from "../../board-demo/ui/BoardDemo";
import { ProductionDemo } from "../../production-demo/ui/ProductionDemo";
import { EditorDemo } from "../../editor-demo/ui/EditorDemo";
import "../style/home.css";
import { Hero } from "./Hero";
import { MakingBear } from "./MakingBear";
import { WolfChase } from "./EdgeEasterEgg";
import { GhostPumpkin } from "./GhostPumpkin";
import { BearBeehive } from "./BearBeehive";
import { ScrollArtwork } from "../../scroll-artwork/ui/ScrollArtwork";

export function Home() {
	const [bearHealed, setBearHealed] = useState(false);
	const healBearFn = useCallback(() => setBearHealed(true), []);
	const resetBearFn = useCallback(() => setBearHealed(false), []);
	const authoringHeadingRef = useRef<HTMLHeadingElement>(null);
	const companionRules = useMemo(
		() => [
			{
				landmarkRef: authoringHeadingRef,
				source: "/media/world/well-fed-beagle.png",
			},
		],
		[],
	);
	return (
		<div
			className="home"
			data-ui="Home"
		>
			<Hero authoringHeadingRef={authoringHeadingRef} />
			<section
				className="home-curiosity"
				id="game"
				data-ui="HomeCuriosity"
				onWheelCapture={(event) => {
					// The canonical camera consumes wheel input; this landing keeps native page scrolling.
					event.stopPropagation();
				}}
			>
				<img
					className="curiosity-sunflowers"
					src="/media/world/sunflowers.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<img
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
					rules={companionRules}
				/>

				<div className="curiosity-thought">
					<h2>
						One small idea.
						<br />
						<em>Then another.</em>
					</h2>
					<p>
						Some things work just as you’d expect. Some take a little imagination. And
						sometimes your brilliant idea leaves a mess on the scissors.
					</p>
				</div>
				<div
					className="curiosity-fire"
					id="gameplay"
				>
					<BoardDemo
						demo="campfire"
						poster="/media/board-demo/poster.webp"
						alt="Firewood, flint and steel, paper and an extinguished campfire, ready to experiment with."
					/>
				</div>
				<p className="curiosity-aside">
					A spark becomes a fire.
					<br />A sheet becomes ash.
					<br />
					<span>A thought becomes “oh.”</span>
				</p>
				<div className="curiosity-tools">
					<BoardDemo
						demo="tools"
						poster="/media/board-demo/tools-poster.webp"
						alt="Scissors beside a dirty brush and fresh bristles."
					/>
				</div>
				<BearBeehive />
			</section>
			<section
				className="home-making"
				data-ui="HomeMaking"
			>
				<MakingBear healed={bearHealed} />
				<img
					className="making-house"
					src="/media/world/house.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt="A little pink-roofed home growing out of a good idea."
				/>
				<div className="making-thought">
					<h2>
						What if a little idea
						<br />
						<em>got a day job?</em>
					</h2>
					<p>
						Trees become timber. Plans become workshops. One useful thing makes the next
						one possible. Before you know it, your little world has a rhythm of its own.
					</p>
				</div>
				<div className="making-workbench">
					<ProductionDemo
						showPreview={false}
						healing
						onCureFn={healBearFn}
						onRestartFn={resetBearFn}
					/>
				</div>
				<GhostPumpkin />
			</section>
			<section
				className="home-authoring"
				id="editor"
				data-ui="HomeAuthoring"
			>
				<img
					className="authoring-portal"
					src="/media/world/workshop-portal.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt="A portal to a workshop full of possibilities."
				/>
				<img
					className="authoring-flying-pig"
					src="/media/world/flying-pig.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<div className="authoring-thought">
					<h2 ref={authoringHeadingRef}>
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
					<EditorDemo />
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
				<WolfChase />
			</section>
			<section
				className="home-arrival"
				id="download"
				data-ui="HomeArrival"
			>
				<img
					className="arrival-flowers"
					src="/media/world/sunflowers.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<img
					className="arrival-tree"
					src="/media/world/tree.png"
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
				<img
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
						No rush. Play offline, keep your progress, come back to your little world.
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
			</section>
		</div>
	);
}
