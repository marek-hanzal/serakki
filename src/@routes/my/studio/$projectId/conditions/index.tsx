import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/conditions/")({}).lazy(async () => {
	const { StudioConditions } = await import("~/condition/ui/StudioConditions");
	return createLazyRoute("/my/studio/$projectId/conditions/")({
		component: StudioConditions,
	});
});
