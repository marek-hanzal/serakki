import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/counters/new")({}).lazy(async () => {
	const { StudioCounterForm } = await import("~/counter-authoring/ui/StudioCounterForm");
	return createLazyRoute("/my/studio/$projectId/counters/new")({
		component: () => <StudioCounterForm />,
	});
});
