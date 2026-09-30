import { lazy, Suspense, useEffect, useState } from "react";

const LiveProductionDetail = lazy(() => import("./LiveProductionDetail"));

/** Native documents keep their preview; each page chooses when to load the production UI and Engine. */
export function ProductionDemo({ autoStart = true }: { readonly autoStart?: boolean }) {
	const [started, setStarted] = useState(false);
	const [generation, setGeneration] = useState(0);
	useEffect(() => {
		if (autoStart) setStarted(true);
	}, [
		autoStart,
	]);
	const preview = (
		<img
			src="/media/production-demo/poster.webp"
			width="1200"
			height="720"
			loading="lazy"
			alt="A small camp with three production recipes, their materials and short crafting times."
		/>
	);
	return (
		<div
			className="production-demo"
			data-ui="ProductionDemo"
		>
			<div className="production-demo-frame">
				{started ? (
					<Suspense fallback={preview}>
						<LiveProductionDetail key={generation} />
					</Suspense>
				) : (
					preview
				)}
			</div>
			<div className="demo-board-controls">
				<p>
					Click an ingredient to bring it over. Right-click to put it back. Click a recipe
					to plan a batch — up to three at a time.
				</p>
				<button
					type="button"
					onClick={() => {
						setStarted(true);
						setGeneration((current) => current + 1);
					}}
				>
					{autoStart || started ? "Restock & restart" : "Try it yourself"}
				</button>
			</div>
		</div>
	);
}
