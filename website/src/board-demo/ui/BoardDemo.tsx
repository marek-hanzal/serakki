import { lazy, Suspense, useState } from "react";

// Native documents keep the poster; Pixi and the Engine load only after a player starts.
const LiveBoard = lazy(() => import("./LiveBoard"));

export function BoardDemo() {
	const [generation, setGeneration] = useState(0);
	return (
		<div
			className="board-demo"
			data-ui="BoardDemo"
		>
			<div className="demo-board-frame">
				{generation === 0 ? (
					<img
						src="/media/fire.jpg"
						width="960"
						height="620"
						loading="lazy"
						alt="Firewood, flint and steel, a campfire, and paper in Serakki."
					/>
				) : (
					<Suspense fallback={<p>Loading your little world…</p>}>
						<LiveBoard key={generation} />
					</Suspense>
				)}
			</div>
			<div className="demo-board-controls">
				<p>
					Add firewood to the campfire, light it with flint and steel, then try burning
					the paper.
				</p>
				<button
					type="button"
					onClick={() => setGeneration((current) => current + 1)}
				>
					{generation === 0 ? "Try it yourself" : "Restart"}
				</button>
			</div>
		</div>
	);
}
