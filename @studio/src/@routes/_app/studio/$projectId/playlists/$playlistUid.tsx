import { createFileRoute } from "@tanstack/react-router";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

/** The route owns exact playlist identity encoding for all of its detail descendants. */
export const Route = createFileRoute("/_app/studio/$projectId/playlists/$playlistUid")({
	params: {
		parse: ({ playlistUid }) => ({
			playlistUid: IdKeySchema.parse(playlistUid),
		}),
		stringify: ({ playlistUid }) => ({
			playlistUid: String(playlistUid),
		}),
	},
});
