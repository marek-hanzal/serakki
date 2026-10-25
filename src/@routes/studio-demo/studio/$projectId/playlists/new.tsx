import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/playlists/new")({}).lazy(
	async () => {
		const { StudioPlaylistForm } = await import("~/music-authoring/ui/StudioPlaylistForm");
		return createLazyRoute("/studio-demo/studio/$projectId/playlists/new")({
			component: StudioPlaylistForm,
		});
	},
);
