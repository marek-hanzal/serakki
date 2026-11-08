import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/counters/")({}).lazy(async () => {
	const { StudioCounters } = await import("~/counter-authoring/ui/StudioCounters");
	return createLazyRoute("/my/studio/$projectId/counters/")({
		component: StudioCounters,
	});
});
