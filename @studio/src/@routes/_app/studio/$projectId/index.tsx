import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/")({}).lazy(async () => {
	const { StudioDashboard } = await import("~studio/authoring-shell/ui/StudioDashboard");
	return createLazyRoute("/_app/studio/$projectId/")({
		component: StudioDashboard,
	});
});
