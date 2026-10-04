import { useDesktopViewport } from "../../viewport/ui/useDesktopViewport";
import { useNearViewportAdmission } from "../../viewport/ui/useNearViewportAdmission";
import { CatchBoundary } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import type { DemoBoardKind } from "../fx/createDemoBoardFx";
import { websitePlayground } from "../../playground/config/websitePlayground";
import { readWebsiteBindingIssueFn } from "../../playground/fn/readWebsiteBindingIssueFn";

const LiveBoard = lazy(() => import("./LiveBoard"));

function BoardFailure() {
	return (
		<div
			className="live-board"
			data-ui="BoardFailure"
		>
			<p className="demo-board-status">
				This world hit a snag. Reload the page to try again.
			</p>
		</div>
	);
}

export function BoardDemo({ demo }: { readonly demo: DemoBoardKind }) {
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop);
	const issue = readWebsiteBindingIssueFn(websitePlayground, {
		kind: "board",
		slot: demo,
	});
	let content = <p className="demo-board-status">The world is waking up…</p>;
	if (issue !== undefined)
		content = (
			<div
				className="live-board"
				data-ui="WebsiteBindingIssue"
			>
				<p className="demo-board-status">{issue}</p>
			</div>
		);
	else if (admitted && desktop)
		content = (
			<CatchBoundary
				getResetKey={() => demo}
				errorComponent={BoardFailure}
				onCatch={(cause) => console.error("Demo Board failed.", cause)}
			>
				<Suspense fallback={<p className="demo-board-status">The world is waking up…</p>}>
					<LiveBoard demo={demo} />
				</Suspense>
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
		</div>
	);
}
