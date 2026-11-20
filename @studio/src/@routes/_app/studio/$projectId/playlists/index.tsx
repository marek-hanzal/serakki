import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/playlists/")({}).lazy(async () => {
	const { StudioPlaylists } = await import("~studio/music-authoring/ui/StudioPlaylists");
	return createLazyRoute("/_app/studio/$projectId/playlists/")({
		component: StudioPlaylists,
	});
});
