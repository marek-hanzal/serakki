import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { useEffect, useRef, useState } from "react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { BoardDemo } from "../../board-demo/ui/BoardDemo";
import type { DemoBoardKind } from "../../board-demo/fx/createDemoBoardFx";
import { desktopMediaQuery } from "../../viewport/ui/useDesktopViewport";

function ExperimentStrip({
	demo,
	from,
	title,
	description,
}: {
	readonly demo: DemoBoardKind;
	readonly from: "left" | "right";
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
					<h3>{title}</h3>
					<p>{description}</p>
				</div>
			</figcaption>
			<div className="experiment-board">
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
					title="Sometimes, it’s that simple."
					description="Go with your first instinct."
				/>
				<ExperimentStrip
					demo="home-04"
					from="left"
					title="Sometimes, quite literally."
					description="An absurd idea can make perfect sense here."
				/>
			</div>
			<div className="experiments-farewell">
				<p>Enough reading. Your world is waiting.</p>
				<a
					className="button"
					href="#download"
				>
					Get Serakki Mini <span>↑</span>
				</a>
			</div>
		</section>
	);
}
