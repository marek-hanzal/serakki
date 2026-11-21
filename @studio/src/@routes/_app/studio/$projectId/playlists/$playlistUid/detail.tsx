import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/playlists/$playlistUid/detail")(
	{},
).lazy(async () => {
	const { StudioPlaylistRoute } = await import("~studio/music-authoring/ui/StudioPlaylistRoute");
	return createLazyRoute("/_app/studio/$projectId/playlists/$playlistUid/detail")({
		component: StudioPlaylistRoute,
	});
});
