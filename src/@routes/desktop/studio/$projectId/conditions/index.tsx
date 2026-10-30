import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/conditions/")({}).lazy(
	async () => {
		const { StudioConditions } = await import("~/condition/ui/StudioConditions");
		return createLazyRoute("/desktop/studio/$projectId/conditions/")({
			component: StudioConditions,
		});
	},
);
