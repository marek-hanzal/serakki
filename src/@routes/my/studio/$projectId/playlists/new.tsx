import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/playlists/new")({}).lazy(async () => {
	const { StudioPlaylistForm } = await import("~/music-authoring/ui/StudioPlaylistForm");
	return createLazyRoute("/my/studio/$projectId/playlists/new")({
		component: StudioPlaylistForm,
	});
});
