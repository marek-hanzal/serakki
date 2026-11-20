import { FailureScreen } from "~/primitive/ui/FailureScreen";
import { useDesktopViewport } from "~web/site-shell/ui/useDesktopViewport";
import { useNearViewportAdmission } from "~web/site-shell/ui/useNearViewportAdmission";
import { CatchBoundary } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import type { boardDemoSlots as BoardDemoSlot } from "~web/board-demo/constant/boardDemoSlots";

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
	readonly demo: BoardDemoSlot;
	readonly frameClassName?: string;
}) {
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop);
	let content = (
		<div
			className="absolute inset-0 grid place-content-center bg-media text-paper"
			data-nosnippet=""
		>
			The world is waking up…
		</div>
	);
	if (admitted && desktop)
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
