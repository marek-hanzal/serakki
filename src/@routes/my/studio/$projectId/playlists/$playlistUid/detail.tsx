import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/my/studio/$projectId/playlists/$playlistUid/detail")(
	{},
).lazy(async () => {
	const { createStudioProjectIdPlaylistsPlaylistUidDetailViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdPlaylistsPlaylistUidDetailViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/playlists/$playlistUid/detail")(
		createStudioProjectIdPlaylistsPlaylistUidDetailViewFn(
			"/my/studio/$projectId/playlists/$playlistUid",
		),
	);
});
