import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/materials/")({}).lazy(async () => {
	const { StudioMaterials } = await import("~studio/material-authoring/ui/StudioMaterials");
	return createLazyRoute("/desktop/studio/$projectId/materials/")({
		component: StudioMaterials,
	});
});
