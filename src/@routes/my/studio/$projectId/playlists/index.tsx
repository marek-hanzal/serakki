import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/playlists/")({}).lazy(async () => {
	const { StudioPlaylists } = await import("~/music-authoring/ui/StudioPlaylists");
	return createLazyRoute("/my/studio/$projectId/playlists/")({
		component: StudioPlaylists,
	});
});
