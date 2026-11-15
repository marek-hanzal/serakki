import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { createFileRoute } from "@tanstack/react-router";

/** The native route owns exact playlist identity encoding for all of its detail descendants. */
export const createStudioProjectIdPlaylistsPlaylistUidRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/playlists/$playlistUid"
		| "/studio-demo/studio/$projectId/playlists/$playlistUid",
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ playlistUid }) => ({
				playlistUid: IdKeySchema.parse(playlistUid),
			}),
			stringify: ({ playlistUid }) => ({
				playlistUid: String(playlistUid),
			}),
		},
	});
