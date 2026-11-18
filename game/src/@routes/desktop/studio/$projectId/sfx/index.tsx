import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/sfx/")({}).lazy(async () => {
	const { StudioSfxManager } = await import("~/sfx-authoring/ui/StudioSfxManager");
	return createLazyRoute("/desktop/studio/$projectId/sfx/")({
		component: StudioSfxManager,
	});
});
