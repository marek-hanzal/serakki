import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/music/")({}).lazy(async () => {
	const { StudioMusicManager } = await import("~studio/music-authoring/ui/StudioMusicManager");
	return createLazyRoute("/desktop/studio/$projectId/music/")({
		component: StudioMusicManager,
	});
});
