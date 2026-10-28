import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/atmospheres/new")({}).lazy(
	async () => {
		const { StudioAtmosphereForm } = await import(
			"~/atmosphere-authoring/ui/StudioAtmosphereForm"
		);
		return createLazyRoute("/studio-demo/studio/$projectId/atmospheres/new")({
			component: StudioAtmosphereForm,
		});
	},
);
