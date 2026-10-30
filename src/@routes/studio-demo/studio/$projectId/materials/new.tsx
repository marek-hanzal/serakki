import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/materials/new")({}).lazy(
	async () => {
		const { StudioMaterialForm } = await import(
			"~/material-authoring/ui/StudioMaterialForm"
		);
		return createLazyRoute("/studio-demo/studio/$projectId/materials/new")({
			component: StudioMaterialForm,
		});
	},
);
