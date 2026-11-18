import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/build")({}).lazy(async () => {
	const { StudioProjectIdBuildView } = await import("~/studio-entry/ui/StudioProjectIdBuildView");
	return createLazyRoute("/studio-demo/studio/$projectId/build")({
		component: StudioProjectIdBuildView,
	});
});
