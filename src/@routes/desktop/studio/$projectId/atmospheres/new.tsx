import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/atmospheres/new")({}).lazy(
	async () => {
		const { StudioAtmosphereForm } = await import(
			"~/atmosphere-authoring/ui/StudioAtmosphereForm"
		);
		return createLazyRoute("/desktop/studio/$projectId/atmospheres/new")({
			component: StudioAtmosphereForm,
		});
	},
);
