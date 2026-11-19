import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/sfx/")({}).lazy(async () => {
	const { StudioSfxManager } = await import("~studio/sfx-authoring/ui/StudioSfxManager");
	return createLazyRoute("/studio-demo/studio/$projectId/sfx/")({
		component: StudioSfxManager,
	});
});
