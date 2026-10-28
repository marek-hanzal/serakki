import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/atmospheres/new")({}).lazy(async () => {
	const { StudioAtmosphereForm } = await import("~/atmosphere-authoring/ui/StudioAtmosphereForm");
	return createLazyRoute("/my/studio/$projectId/atmospheres/new")({
		component: StudioAtmosphereForm,
	});
});
