import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/counters/new")({}).lazy(
	async () => {
		const { StudioCounterForm } = await import("~/counter-authoring/ui/StudioCounterForm");
		return createLazyRoute("/desktop/studio/$projectId/counters/new")({
			component: () => <StudioCounterForm />,
		});
	},
);
