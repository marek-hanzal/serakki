import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/build")({}).lazy(async () => {
	const { StudioProjectIdBuildView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdBuildView"
	);
	return createLazyRoute("/_app/studio/$projectId/build")({
		component: StudioProjectIdBuildView,
	});
});
