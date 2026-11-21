import type { GameConfig } from "~/game-config/type/GameConfig";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
import { isMatching } from "ts-pattern";

/** Studio and MCP use the canonical reference traversal, including every outcome owner. */
export const readSpaceDeleteBlockersFn = (config: GameConfig, spaceUid: number) => {
	const spaces = config.spaces.filter((entry) => entry.uid !== spaceUid);
	return validateConfigReferencesFn({
		config: {
			...config,
			spaces,
		},
		provenance: {
			itemSourceById: new Map(),
		},
	})
		.filter(
			isMatching({
				code: "config:missing-reference",
				reference: "space",
				referenceId: spaceUid,
			}),
		)
		.map((entry) => ({
			...entry,
			message: entry.message.replace("references missing space", "references space"),
		}));
};
