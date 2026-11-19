import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/counters/")({}).lazy(
	async () => {
		const { StudioCounters } = await import("~studio/counter-authoring/ui/StudioCounters");
		return createLazyRoute("/studio-demo/studio/$projectId/counters/")({
			component: StudioCounters,
		});
	},
);
