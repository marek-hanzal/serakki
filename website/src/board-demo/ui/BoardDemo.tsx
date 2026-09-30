import { Play, RotateCcw } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import type { DemoBoardKind } from "../fx/createDemoBoardFx";

// Native documents keep the poster; Pixi and the Engine load only after a player starts.
const LiveBoard = lazy(() => import("./LiveBoard"));

export function BoardDemo({
	demo,
	poster,
	alt,
}: {
	readonly demo: DemoBoardKind;
	readonly poster: string;
	readonly alt: string;
}) {
	const [generation, setGeneration] = useState(0);
	return (
		<div
			className="board-demo"
			data-ui="BoardDemo"
			data-ui-demo={demo}
		>
			<div className="demo-board-frame">
				{generation === 0 ? (
					<img
						src={poster}
						width="1400"
						height="907"
						loading="lazy"
						alt={alt}
					/>
				) : (
					<Suspense fallback={<p>Loading your little world…</p>}>
						<LiveBoard
							key={`${demo}:${generation}`}
							demo={demo}
						/>
					</Suspense>
				)}
			</div>
			<div className="board-demo-controls flex justify-end pt-1 pr-6">
				<button
					className="inline-flex items-center gap-1.5"
					type="button"
					onClick={() => setGeneration((current) => current + 1)}
				>
					{generation === 0 ? <Play size={14} /> : <RotateCcw size={14} />}
					{generation === 0 ? "Try it yourself" : "Restart"}
				</button>
			</div>
		</div>
	);
}
