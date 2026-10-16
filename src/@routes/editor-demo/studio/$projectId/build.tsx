import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/editor-demo/studio/$projectId/build")({}).lazy(async () => {
	const { StudioProjectIdBuildView } = await import("~/editor-entry/ui/StudioProjectIdBuildView");
	return createLazyRoute("/editor-demo/studio/$projectId/build")({
		component: StudioProjectIdBuildView,
	});
});
