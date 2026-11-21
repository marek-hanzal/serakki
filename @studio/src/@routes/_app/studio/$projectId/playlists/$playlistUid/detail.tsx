import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/playlists/$playlistUid/detail")(
	{},
).lazy(async () => {
	const { StudioProjectIdPlaylistsPlaylistUidDetailView } = await import(
		"~studio/studio-entry/ui/StudioProjectIdPlaylistsPlaylistUidDetailView"
	);
	return createLazyRoute("/_app/studio/$projectId/playlists/$playlistUid/detail")({
		component: StudioProjectIdPlaylistsPlaylistUidDetailView,
	});
});
