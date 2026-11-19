import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/build")({}).lazy(async () => {
	const { StudioProjectIdBuildView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdBuildView"
	);
	return createLazyRoute("/desktop/studio/$projectId/build")({
		component: StudioProjectIdBuildView,
	});
});
