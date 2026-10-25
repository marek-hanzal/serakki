import { createFileRoute } from "@tanstack/react-router";
import { Result } from "effect";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

/** The native route owns exact playlist identity encoding for all of its detail descendants. */
export const createStudioProjectIdPlaylistsPlaylistUidRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/playlists/$playlistUid"
		| "/my/studio/$projectId/playlists/$playlistUid"
		| "/studio-demo/studio/$projectId/playlists/$playlistUid",
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ playlistUid }) => ({
				playlistUid: Result.getOrThrowWith(
					decodeRouteIdFn(playlistUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ playlistUid }) => ({
				playlistUid: encodeRouteIdFn(playlistUid),
			}),
		},
	});
