import type { GameConfig } from "~/game-config/type/GameConfig";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";

/** One hypothetical removal uses the same exact reference traversal as canonical admission. */
export const readPlaylistDeleteBlockersFn = (config: GameConfig, playlistUid: string) =>
	validateConfigReferencesFn({
		config: {
			...config,
			music: {
				playlist: [],
				...config.music,
				playlists: Object.fromEntries(
					Object.entries(config.music?.playlists ?? {}).filter(
						([uid]) => uid !== playlistUid,
					),
				),
			},
		},
		provenance: {
			itemSourceById: new Map(),
		},
	}).filter(
		(entry) =>
			entry.code === "config:missing-reference" &&
			entry.reference === "playlist" &&
			entry.referenceId === playlistUid,
	);
