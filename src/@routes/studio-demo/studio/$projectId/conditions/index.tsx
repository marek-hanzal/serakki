import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/conditions/")({}).lazy(
	async () => {
		const { StudioConditions } = await import("~/condition/ui/StudioConditions");
		return createLazyRoute("/studio-demo/studio/$projectId/conditions/")({
			component: StudioConditions,
		});
	},
);
