import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/materials/new")({}).lazy(async () => {
	const { StudioMaterialForm } = await import("~/material-authoring/ui/StudioMaterialForm");
	return createLazyRoute("/my/studio/$projectId/materials/new")({
		component: StudioMaterialForm,
	});
});
