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
			<div
				className="demo-board-status"
				data-nosnippet=""
			>
				This world hit a snag. Reload the page to try again.
			</div>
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
	let content = (
		<div
			className="demo-board-status"
			data-nosnippet=""
		>
			The world is waking up…
		</div>
	);
	if (issue !== undefined)
		content = (
			<div
				className="live-board"
				data-ui="WebsiteBindingIssue"
			>
				<div
					className="demo-board-status"
					data-nosnippet=""
				>
					{issue}
				</div>
			</div>
		);
	else if (admitted && desktop)
		content = (
			<CatchBoundary
				getResetKey={() => demo}
				errorComponent={BoardFailure}
				onCatch={(cause) => console.error("Demo Board failed.", cause)}
			>
				<Suspense
					fallback={
						<div
							className="demo-board-status"
							data-nosnippet=""
						>
							The world is waking up…
						</div>
					}
				>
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
