import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/build")({}).lazy(async () => {
	const { StudioBuildRoute } = await import("~studio/studio-build/ui/StudioBuildRoute");
	return createLazyRoute("/_app/studio/$projectId/build")({
		component: StudioBuildRoute,
	});
});
