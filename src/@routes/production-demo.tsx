import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { activateWebsiteDocumentFx } from "~/website-runtime/fx/activateWebsiteDocumentFx";
import { lazy } from "react";
const LiveProductionDetail = lazy(() => import("~/production-demo/ui/LiveProductionDetail"));
import stylesheetUrl from "~/main.css?url";
function useProductionStarted() {
	return () =>
		window.parent.postMessage(
			{
				type: "serakki:production-started",
			},
			window.location.origin,
		);
}
function ProductionDocument() {
	const startedFn = useProductionStarted();
	return <LiveProductionDetail onStartFn={startedFn} />;
}
export const Route = createFileRoute("/production-demo")({
	ssr: false,
	preload: false,
	head: () => ({
		meta: [
			{
				name: "robots",
				content: "noindex",
			},
		],
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
		],
	}),
	beforeLoad: () => Effect.runSync(activateWebsiteDocumentFx),
	component: ProductionDocument,
});
