import type { GameConfig } from "~/game-config/type/GameConfig";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";

/** One hypothetical removal uses the same exact reference traversal as canonical admission. */
export const readPlaylistDeleteBlockersFn = (config: GameConfig, playlistUid: number) =>
	validateConfigReferencesFn({
		config: {
			...config,
			music: {
				...config.music,
				playlists: Object.fromEntries(
					Object.entries(config.music?.playlists ?? {}).filter(
						([uid]) => Number(uid) !== playlistUid,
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
