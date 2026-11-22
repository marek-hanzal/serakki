import { createFileRoute, createLazyRoute } from "@tanstack/react-router";
import { PlaylistSectionSearchSchema } from "~studio/music-authoring/schema/PlaylistSectionSearchSchema";

export const Route = createFileRoute("/_app/studio/$projectId/playlists/$playlistUid/detail")({
	validateSearch: PlaylistSectionSearchSchema,
}).lazy(async () => {
	const { StudioPlaylistRoute } = await import("~studio/music-authoring/ui/StudioPlaylistRoute");
	return createLazyRoute("/_app/studio/$projectId/playlists/$playlistUid/detail")({
		component: () => (
			<StudioPlaylistRoute
				mode="detail"
				section={Route.useSearch().section}
			/>
		),
	});
});
