import { CatchBoundary } from "@tanstack/react-router";
import { RotateCcw } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import type { DemoBoardKind } from "../fx/createDemoBoardFx";

function BoardSession({ demo }: { readonly demo: DemoBoardKind }) {
	// Remounting retries a rejected lazy import as well as replacing the session.
	const [LiveBoard] = useState(() => lazy(() => import("./LiveBoard")));
	return (
		<Suspense fallback={<p className="demo-board-status">Loading your little world…</p>}>
			<LiveBoard demo={demo} />
		</Suspense>
	);
}

function BoardFailure() {
	return (
		<div
			className="live-board"
			data-ui="BoardFailure"
		>
			<p className="demo-board-status">This little world hit a snag. Try resetting it.</p>
		</div>
	);
}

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
	const [started, setStarted] = useState(false);
	useEffect(() => setStarted(true), []);
	return (
		<div
			className="board-demo"
			data-ui="BoardDemo"
			data-ui-demo={demo}
		>
			<div className="demo-board-frame">
				{!started ? (
					<img
						src={poster}
						width="1400"
						height="907"
						loading="lazy"
						alt={alt}
					/>
				) : (
					<CatchBoundary
						key={`${demo}:${generation}`}
						getResetKey={() => generation}
						errorComponent={BoardFailure}
						onCatch={(cause) => console.error("Demo Board failed.", cause)}
					>
						<BoardSession demo={demo} />
					</CatchBoundary>
				)}
			</div>
			<div className="board-demo-controls flex justify-end pt-1 pr-6">
				<button
					className="inline-flex items-center gap-1.5"
					type="button"
					onClick={() => setGeneration((current) => current + 1)}
				>
					<RotateCcw size={14} />
					Reset
				</button>
			</div>
		</div>
	);
}
