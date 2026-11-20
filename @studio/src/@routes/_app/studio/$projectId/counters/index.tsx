import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/counters/")({}).lazy(async () => {
	const { StudioCounters } = await import("~studio/counter-authoring/ui/StudioCounters");
	return createLazyRoute("/_app/studio/$projectId/counters/")({
		component: StudioCounters,
	});
});
