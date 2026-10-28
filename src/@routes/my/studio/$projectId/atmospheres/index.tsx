import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/atmospheres/")({}).lazy(async () => {
	const { StudioAtmospheres } = await import("~/atmosphere-authoring/ui/StudioAtmospheres");
	return createLazyRoute("/my/studio/$projectId/atmospheres/")({
		component: StudioAtmospheres,
	});
});
