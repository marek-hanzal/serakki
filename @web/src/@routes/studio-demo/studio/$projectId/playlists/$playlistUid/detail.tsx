import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
export const Route = createFileRoute(
	"/studio-demo/studio/$projectId/playlists/$playlistUid/detail",
)({}).lazy(async () => {
	const { createStudioProjectIdPlaylistsPlaylistUidDetailViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdPlaylistsPlaylistUidDetailViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/playlists/$playlistUid/detail")(
		createStudioProjectIdPlaylistsPlaylistUidDetailViewFn(
			"/studio-demo/studio/$projectId/playlists/$playlistUid",
		),
	);
});
