import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/atmospheres/")({}).lazy(async () => {
	const { StudioAtmospheres } = await import("~studio/atmosphere-authoring/ui/StudioAtmospheres");
	return createLazyRoute("/_app/studio/$projectId/atmospheres/")({
		component: StudioAtmospheres,
	});
});
