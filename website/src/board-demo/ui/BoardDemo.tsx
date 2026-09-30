import { lazy, Suspense, useState, type ReactNode } from "react";
import type { DemoBoardKind } from "../fx/createDemoBoardFx";

// Native documents keep the poster; Pixi and the Engine load only after a player starts.
const LiveBoard = lazy(() => import("./LiveBoard"));

export function BoardDemo({
	demo,
	poster,
	alt,
	children,
}: {
	readonly demo: DemoBoardKind;
	readonly poster: string;
	readonly alt: string;
	readonly children: ReactNode;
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
						width="2348"
						height="1520"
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
			<div className="demo-board-controls">
				<p>{children}</p>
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
