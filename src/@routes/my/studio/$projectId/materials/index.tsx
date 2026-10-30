import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/materials/")({}).lazy(async () => {
	const { StudioMaterials } = await import("~/material-authoring/ui/StudioMaterials");
	return createLazyRoute("/my/studio/$projectId/materials/")({
		component: StudioMaterials,
	});
});
