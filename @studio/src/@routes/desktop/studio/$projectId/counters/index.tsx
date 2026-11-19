import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/counters/")({}).lazy(async () => {
	const { StudioCounters } = await import("~studio/counter-authoring/ui/StudioCounters");
	return createLazyRoute("/desktop/studio/$projectId/counters/")({
		component: StudioCounters,
	});
});
