import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/build")({}).lazy(async () => {
	const { StudioProjectIdBuildView } = await import("~/studio-entry/ui/StudioProjectIdBuildView");
	return createLazyRoute("/my/studio/$projectId/build")({
		component: StudioProjectIdBuildView,
	});
});
