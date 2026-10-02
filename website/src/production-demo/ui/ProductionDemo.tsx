import { DesktopDemoImage } from "../../viewport/ui/DesktopDemoImage";
import { useDesktopViewport } from "../../viewport/ui/useDesktopViewport";
import { useNearViewportAdmission } from "../../viewport/ui/useNearViewportAdmission";
import { lazy, Suspense, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { useProductionDemoController } from "./useProductionDemoController";
import { websitePlayground } from "../../playground/config/websitePlayground";
import { readWebsiteBindingIssueFn } from "../../playground/fn/readWebsiteBindingIssueFn";

const LiveProductionDetail = lazy(() => import("./LiveProductionDetail"));

/** Each page chooses activation and fallback; the landing starts without a poster. */
export function ProductionDemo({
	autoStart = true,
	showPreview = true,
	healing = false,
	onCureFn,
	onRestartFn,
}: {
	readonly autoStart?: boolean;
	readonly showPreview?: boolean;
	readonly onRestartFn?: () => void;
} & useProductionDemoController.Props) {
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop && autoStart);
	const [started, setStarted] = useState(false);
	const [generation, setGeneration] = useState(0);
	const slot = healing ? "home" : "game";
	const issue = readWebsiteBindingIssueFn(websitePlayground, {
		kind: "lines",
		slot,
	});
	const preview = showPreview ? (
		<DesktopDemoImage
			src="/media/production-demo/poster.webp"
			width="1200"
			height="720"
			loading="lazy"
			alt="A small camp with production recipes, their materials and short crafting times."
		/>
	) : (
		<p className="production-demo-status">Opening the workshop…</p>
	);
	let content = preview;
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
			<Suspense fallback={preview}>
				<LiveProductionDetail
					key={generation}
					healing={healing}
					onCureFn={onCureFn}
				/>
			</Suspense>
		);
	return (
		<div
			ref={hostRef}
			className="production-demo"
			data-ui="ProductionDemo"
			data-ui-healing={healing}
		>
			<div className="production-demo-frame">{content}</div>
			<div className="demo-board-controls pr-6">
				{!healing && (
					<p>
						Click an ingredient to bring it over. Right-click to put it back. Click a
						recipe to plan a batch — up to three at a time.
					</p>
				)}
				<button
					type="button"
					onClick={() => {
						onRestartFn?.();
						setStarted(true);
						setGeneration((current) => current + 1);
					}}
				>
					{!showPreview && <RotateCcw size={14} />}
					{autoStart || started ? "Restock & restart" : "Try it yourself"}
				</button>
			</div>
		</div>
	);
}
