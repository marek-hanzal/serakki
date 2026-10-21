import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/music/")({}).lazy(async () => {
	const { StudioMusicManager } = await import("~/music-authoring/ui/StudioMusicManager");
	return createLazyRoute("/my/studio/$projectId/music/")({
		component: StudioMusicManager,
	});
});
