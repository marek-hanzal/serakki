import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/music/")({}).lazy(async () => {
	const { StudioMusicManager } = await import("~studio/music-authoring/ui/StudioMusicManager");
	return createLazyRoute("/_app/studio/$projectId/music/")({
		component: StudioMusicManager,
	});
});
