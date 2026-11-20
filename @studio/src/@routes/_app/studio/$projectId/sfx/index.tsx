import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/sfx/")({}).lazy(async () => {
	const { StudioSfxManager } = await import("~studio/sfx-authoring/ui/StudioSfxManager");
	return createLazyRoute("/_app/studio/$projectId/sfx/")({
		component: StudioSfxManager,
	});
});
