import { lazy, Suspense, useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";

const LiveProductionDetail = lazy(() => import("./LiveProductionDetail"));

/** Each page chooses activation and fallback; the landing starts without a poster. */
export function ProductionDemo({
	autoStart = true,
	showPreview = true,
}: {
	readonly autoStart?: boolean;
	readonly showPreview?: boolean;
}) {
	const [started, setStarted] = useState(false);
	const [generation, setGeneration] = useState(0);
	useEffect(() => {
		if (autoStart) setStarted(true);
	}, [
		autoStart,
	]);
	const preview = showPreview ? (
		<img
			src="/media/production-demo/poster.webp"
			width="1200"
			height="720"
			loading="lazy"
			alt="A small camp with three production recipes, their materials and short crafting times."
		/>
	) : (
		<p className="production-demo-status">Opening the workshop…</p>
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
			<div className="demo-board-controls pr-6">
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
					{!showPreview && <RotateCcw size={14} />}
					{autoStart || started ? "Restock & restart" : "Try it yourself"}
				</button>
			</div>
		</div>
	);
}
