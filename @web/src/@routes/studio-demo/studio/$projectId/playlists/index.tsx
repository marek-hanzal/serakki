import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/studio-demo/studio/$projectId/playlists/")({}).lazy(
	async () => {
		const { StudioPlaylists } = await import("~studio/music-authoring/ui/StudioPlaylists");
		return createLazyRoute("/studio-demo/studio/$projectId/playlists/")({
			component: StudioPlaylists,
		});
	},
);
