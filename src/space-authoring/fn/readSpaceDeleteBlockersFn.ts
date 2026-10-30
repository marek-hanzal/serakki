import type { GameConfig } from "~/game-config/type/GameConfig";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";

/** Studio and MCP use the canonical reference traversal, including every outcome owner. */
export const readSpaceDeleteBlockersFn = (config: GameConfig, spaceUid: string) =>
	validateConfigReferencesFn({
		config: {
			...config,
			spaces: config.spaces?.filter((entry) => entry.uid !== spaceUid),
		},
		provenance: {
			itemSourceById: new Map(),
		},
	})
		.filter(
			(entry) =>
				entry.code === "config:missing-reference" &&
				entry.reference === "space" &&
				entry.referenceId === spaceUid,
		)
		.map((entry) => ({
			...entry,
			// Removal above is hypothetical: blockers describe existing references, not missing data.
			message: entry.message.replace("references missing space", "references space"),
		}));
