import { DesktopDemoImage } from "../../viewport/ui/DesktopDemoImage";
import { useDesktopViewport } from "../../viewport/ui/useDesktopViewport";
import { useNearViewportAdmission } from "../../viewport/ui/useNearViewportAdmission";
import { CatchBoundary } from "@tanstack/react-router";
import { RotateCcw } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import type { DemoBoardKind } from "../fx/createDemoBoardFx";
import { websitePlayground } from "../../playground/config/websitePlayground";
import { readWebsiteBindingIssueFn } from "../../playground/fn/readWebsiteBindingIssueFn";

function BoardSession({ demo }: { readonly demo: DemoBoardKind }) {
	// Remounting retries a rejected lazy import as well as replacing the session.
	const [LiveBoard] = useState(() => lazy(() => import("./LiveBoard")));
	return (
		<Suspense fallback={<p className="demo-board-status">Loading the experiment…</p>}>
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
			<p className="demo-board-status">The experiment hit a snag. Try resetting it.</p>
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
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop);
	const [generation, setGeneration] = useState(0);
	const [started, setStarted] = useState(false);
	const issue = readWebsiteBindingIssueFn(websitePlayground, {
		kind: "board",
		slot: demo,
	});
	let content = (
		<DesktopDemoImage
			src={poster}
			width="1400"
			height="907"
			loading="lazy"
			alt={alt}
		/>
	);
	if (issue !== undefined)
		content = (
			<div
				className="live-board"
				data-ui="WebsiteBindingIssue"
			>
				<p className="demo-board-status">{issue}</p>
			</div>
		);
	else if ((started || admitted) && desktop)
		content = (
			<CatchBoundary
				key={`${demo}:${generation}`}
				getResetKey={() => generation}
				errorComponent={BoardFailure}
				onCatch={(cause) => console.error("Demo Board failed.", cause)}
			>
				<BoardSession demo={demo} />
			</CatchBoundary>
		);
	return (
		<div
			ref={hostRef}
			className="board-demo"
			data-ui="BoardDemo"
			data-ui-demo={demo}
			onWheelCapture={(event) => {
				// Stop the canvas camera before it prevents the native document scroll.
				event.stopPropagation();
			}}
		>
			<div className="demo-board-frame">{content}</div>
			<div className="board-demo-controls flex justify-end pt-1 pr-6">
				<button
					className="inline-flex items-center gap-1.5"
					type="button"
					onClick={() => {
						setStarted(true);
						setGeneration((current) => current + 1);
					}}
				>
					<RotateCcw size={14} />
					Reset
				</button>
			</div>
		</div>
	);
}
