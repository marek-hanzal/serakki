import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/sfx/")({}).lazy(async () => {
	const { StudioSfxManager } = await import("~/sfx-authoring/ui/StudioSfxManager");
	return createLazyRoute("/my/studio/$projectId/sfx/")({
		component: StudioSfxManager,
	});
});
