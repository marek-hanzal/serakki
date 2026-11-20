import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/_app/studio/$projectId/playlists/$playlistUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdPlaylistsPlaylistUidDetailViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdPlaylistsPlaylistUidDetailViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/playlists/$playlistUid/detail")(
		createStudioProjectIdPlaylistsPlaylistUidDetailViewFn(
			"/_app/studio/$projectId/playlists/$playlistUid",
		),
	);
});
