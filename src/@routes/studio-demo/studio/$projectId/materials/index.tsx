import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/materials/")({}).lazy(
	async () => {
		const { StudioMaterials } = await import("~/material-authoring/ui/StudioMaterials");
		return createLazyRoute("/studio-demo/studio/$projectId/materials/")({
			component: StudioMaterials,
		});
	},
);
