import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/playlists/")({}).lazy(async () => {
	const { StudioPlaylists } = await import("~studio/music-authoring/ui/StudioPlaylists");
	return createLazyRoute("/desktop/studio/$projectId/playlists/")({
		component: StudioPlaylists,
	});
});
