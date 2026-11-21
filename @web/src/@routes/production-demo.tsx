import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { activateWebsiteDocumentFx } from "~web/website-runtime/fx/activateWebsiteDocumentFx";
import { lazy } from "react";
const LiveProductionDetail = lazy(
	createClientOnlyFn(() => import("~web/production-demo/ui/LiveProductionDetail")),
);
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
			// Embedded demo document: the landing page frames it, so it stays out of search results.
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
	beforeLoad: createClientOnlyFn(() => Effect.runSync(activateWebsiteDocumentFx)),
	component: createClientOnlyFn(ProductionDocument),
});
