import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/music/")({}).lazy(async () => {
	const { StudioMusicManager } = await import("~studio/music-authoring/ui/StudioMusicManager");
	return createLazyRoute("/studio-demo/studio/$projectId/music/")({
		component: StudioMusicManager,
	});
});
