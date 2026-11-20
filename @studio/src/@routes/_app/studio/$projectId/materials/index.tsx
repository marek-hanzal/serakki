import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/materials/")({}).lazy(async () => {
	const { StudioMaterials } = await import("~studio/material-authoring/ui/StudioMaterials");
	return createLazyRoute("/_app/studio/$projectId/materials/")({
		component: StudioMaterials,
	});
});
