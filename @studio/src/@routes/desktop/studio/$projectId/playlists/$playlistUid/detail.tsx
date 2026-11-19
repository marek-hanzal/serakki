import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/desktop/studio/$projectId/playlists/$playlistUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdPlaylistsPlaylistUidDetailViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdPlaylistsPlaylistUidDetailViewFn"
	);
	return createLazyRoute("/desktop/studio/$projectId/playlists/$playlistUid/detail")(
		createStudioProjectIdPlaylistsPlaylistUidDetailViewFn(
			"/desktop/studio/$projectId/playlists/$playlistUid",
		),
	);
});
