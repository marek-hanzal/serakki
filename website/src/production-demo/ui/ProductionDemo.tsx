import { useDesktopViewport } from "../../viewport/ui/useDesktopViewport";
import { useNearViewportAdmission } from "../../viewport/ui/useNearViewportAdmission";
import { lazy, Suspense, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { useProductionDemoController } from "./useProductionDemoController";
import { websitePlayground } from "../../playground/config/websitePlayground";
import { readWebsiteBindingIssueFn } from "../../playground/fn/readWebsiteBindingIssueFn";

const LiveProductionDetail = lazy(() => import("./LiveProductionDetail"));

/** The landing binds one authored root Item and opens its canonical production controls. */
export function ProductionDemo({
	onStartFn,
	onRestartFn,
}: {
	readonly onRestartFn?: () => void;
} & useProductionDemoController.Props) {
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop);
	const [started, setStarted] = useState(false);
	const [generation, setGeneration] = useState(0);
	const issue = readWebsiteBindingIssueFn(websitePlayground, {
		kind: "lines",
		slot: "home",
	});
	const pending = <p className="production-demo-status">Opening the workshop…</p>;
	let content = pending;
	if (issue !== undefined)
		content = (
			<p
				className="production-demo-status"
				data-ui="WebsiteBindingIssue"
			>
				{issue}
			</p>
		);
	else if ((started || admitted) && desktop)
		content = (
			<Suspense fallback={pending}>
				<LiveProductionDetail
					key={generation}
					onStartFn={onStartFn}
				/>
			</Suspense>
		);
	return (
		<div
			ref={hostRef}
			className="production-demo"
			data-ui="ProductionDemo"
		>
			<div className="production-demo-frame">{content}</div>
			<div className="demo-board-controls pr-6">
				<button
					type="button"
					onClick={() => {
						onRestartFn?.();
						setStarted(true);
						setGeneration((current) => current + 1);
					}}
				>
					<RotateCcw size={14} />
					Restock & restart
				</button>
			</div>
		</div>
	);
}
