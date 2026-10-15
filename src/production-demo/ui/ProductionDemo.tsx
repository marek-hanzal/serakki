import { useDesktopViewport } from "~/ui/ui/useDesktopViewport";
import { useNearViewportAdmission } from "~/viewport/ui/useNearViewportAdmission";
import { lazy, Suspense } from "react";
import type { useProductionDemoController } from "~/production-demo/ui/useProductionDemoController";
import { websitePlayground } from "~/site-playground/config/websitePlayground";
import { readWebsiteBindingIssueFn } from "~/site-playground/fn/readWebsiteBindingIssueFn";

const ProductionFrame = lazy(() => import("~/production-demo/ui/ProductionFrame"));

/** The landing binds one authored root Item and opens its canonical production controls. */
export function ProductionDemo({ onStartFn }: useProductionDemoController.Props) {
	const desktop = useDesktopViewport();
	const { hostRef, admitted } = useNearViewportAdmission(desktop);
	const issue = readWebsiteBindingIssueFn(websitePlayground, {
		kind: "lines",
	});
	const pending = (
		<div
			className="production-demo-status"
			data-nosnippet=""
		>
			Opening the workshop…
		</div>
	);
	let content = pending;
	if (issue !== undefined)
		content = (
			<div
				className="production-demo-status"
				data-ui="WebsiteBindingIssue"
				data-nosnippet=""
			>
				{issue}
			</div>
		);
	else if (admitted && desktop)
		content = (
			<Suspense fallback={pending}>
				<ProductionFrame onStartFn={onStartFn} />
			</Suspense>
		);
	return (
		<div
			ref={hostRef}
			className="production-demo"
			data-ui="ProductionDemo"
		>
			<div className="production-demo-frame">{content}</div>
		</div>
	);
}
