import { FailureScreen } from "~/ui/ui/FailureScreen";
import { useDesktopViewport } from "~/ui/ui/useDesktopViewport";
import { useNearViewportAdmission } from "~/viewport/ui/useNearViewportAdmission";
import { CatchBoundary } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import type { websiteBoardSlots as WebsiteBoardSlot } from "~web/site-playground/constant/websiteBoardSlots";
import { websitePlayground } from "~web/site-playground/config/websitePlayground";
import { readWebsiteBindingIssueFn } from "~web/site-playground/fn/readWebsiteBindingIssueFn";

const LiveBoard = lazy(() => import("~web/board-demo/ui/LiveBoard"));

function BoardFailure() {
	return (
		<div
			className="absolute inset-0"
			data-nosnippet=""
		>
			<FailureScreen
				dataUi="BoardFailure"
				title="This world could not continue"
				description="The preview stopped after an unexpected error. Reload the page to try again."
			/>
		</div>
	);
}

export function BoardDemo({
	demo,
	frameClassName = "aspect-[2348/1520] rounded-media",
}: {
	readonly demo: WebsiteBoardSlot;
	readonly frameClassName?: string;
}) {
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop);
	const issue = readWebsiteBindingIssueFn(websitePlayground, {
		kind: "board",
		slot: demo,
	});
	let content = (
		<div
			className="absolute inset-0 grid place-content-center bg-media text-paper"
			data-nosnippet=""
		>
			The world is waking up…
		</div>
	);
	if (issue !== undefined)
		content = (
			<div
				className="absolute inset-0"
				data-nosnippet=""
			>
				<FailureScreen
					dataUi="WebsiteBindingIssue"
					title="This world could not open"
					description="The preview could not be prepared. Please try again later."
				/>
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
							className="absolute inset-0 grid place-content-center bg-media text-paper"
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
			className="max-[1280px]:hidden"
			data-ui="BoardDemo"
			data-ui-demo={demo}
		>
			<div
				data-ui="BoardDemoFrame"
				className={`relative overflow-hidden bg-media ${frameClassName}`}
			>
				{content}
			</div>
		</div>
	);
}
