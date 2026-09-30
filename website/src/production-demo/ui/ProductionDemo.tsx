import { lazy, Suspense, useEffect, useState } from "react";

const LiveProductionDetail = lazy(() => import("./LiveProductionDetail"));

/** Native documents keep their preview; the real production UI starts automatically after hydration. */
export function ProductionDemo() {
	const [mounted, setMounted] = useState(false);
	const [generation, setGeneration] = useState(0);
	useEffect(() => setMounted(true), []);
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
				{mounted ? (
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
					onClick={() => setGeneration((current) => current + 1)}
				>
					Restock &amp; restart
				</button>
			</div>
		</div>
	);
}
