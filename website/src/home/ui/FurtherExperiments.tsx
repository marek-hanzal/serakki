import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { useEffect, useRef, useState } from "react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { BoardDemo } from "../../board-demo/ui/BoardDemo";
import type { DemoBoardKind } from "../../board-demo/fx/createDemoBoardFx";
import { desktopMediaQuery } from "../../viewport/ui/useDesktopViewport";

function ExperimentStrip({
	demo,
	from,
	lead,
	title,
	description,
}: {
	readonly demo: DemoBoardKind;
	readonly from: "left" | "right";
	readonly lead: string;
	readonly title: string;
	readonly description: string;
}) {
	const hostRef = useRef<HTMLElement>(null);
	const [entered, setEntered] = useState(false);
	useEffect(() => {
		const host = hostRef.current;
		if (host === null || entered) return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.intersectionRatio >= 0.25)) return;
				setEntered(true);
			},
			{
				threshold: 0.25,
			},
		);
		observer.observe(host);
		return () => observer.disconnect();
	}, [
		entered,
	]);
	return (
		<figure
			ref={hostRef}
			className="experiment-strip"
			{...readDataUiFn({
				dataUi: "ExperimentStrip",
				state: {
					from,
					entered,
				},
			})}
		>
			<figcaption className="experiment-ribbon">
				<div className="experiment-copy">
					<h3>
						<span>{lead}</span>
						<em>{title}</em>
					</h3>
					<p>{description}</p>
				</div>
				<svg
					className="experiment-scribble"
					viewBox="0 0 1120 460"
					fill="none"
				>
					<path d="M120 305 C190 288 275 294 330 286 M130 314 C205 300 267 305 312 296" />
					<path d="M305 350 C382 390 429 352 400 331 C373 316 371 372 450 350 L488 326 M463 325 L488 326 L481 350" />
					<ellipse
						cx="990"
						cy="245"
						rx="230"
						ry="190"
					/>
					<path d="M712 124 C793 74 916 81 992 112" />
				</svg>
			</figcaption>
			<div className="experiment-board">
				<svg
					className="experiment-spark"
					viewBox="0 0 100 100"
					fill="none"
				>
					<path d="M50 8 C48 36 38 45 12 50 C38 52 48 65 50 92 C53 63 65 53 89 50 C62 46 53 34 50 8Z" />
					<path d="M80 5 L77 20 M89 12 L69 13 M15 82 L22 70 M12 72 L26 80" />
				</svg>
				<Hydrate when={media(desktopMediaQuery)}>
					<BoardDemo demo={demo} />
				</Hydrate>
			</div>
		</figure>
	);
}

export function FurtherExperiments() {
	return (
		<section
			className="home-experiments"
			data-ui="FurtherExperiments"
			id="experiments"
		>
			<div className="experiments-introduction">
				<h2>
					Still here?
					<br />
					<em>Try something else.</em>
				</h2>
			</div>
			<div className="experiments-boards">
				<ExperimentStrip
					demo="home-03"
					from="right"
					lead="Sometimes, it’s that"
					title="simple."
					description="Go with your first instinct."
				/>
				<ExperimentStrip
					demo="home-04"
					from="left"
					lead="Sometimes, quite"
					title="literally."
					description="An absurd idea can make perfect sense here."
				/>
			</div>
			<a
				className="experiments-farewell"
				data-ui="FinalPlayInvitation"
				href="#download"
			>
				<div className="farewell-copy">
					<h3>
						Your next “what if?”
						<em>starts here.</em>
					</h3>
					<p>Free to play. Offline. Mac, Windows & Linux.</p>
					<span className="farewell-download">
						Download Serakki Mini <span>↓</span>
					</span>
				</div>
				<ArtworkImage
					className="farewell-camp"
					src={readWebsiteImageSourceFn("world-lit-base-camp")}
					width="1024"
					height="1024"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="farewell-cow"
					src={readWebsiteImageSourceFn("world-amethyst-cow")}
					width="640"
					height="640"
					loading="lazy"
					alt=""
				/>
			</a>
		</section>
	);
}
