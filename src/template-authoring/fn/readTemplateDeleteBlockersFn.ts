import type { GameConfig } from "~/game-config/type/GameConfig";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";

/** Studio and MCP use the canonical reference traversal, including every outcome owner. */
export const readTemplateDeleteBlockersFn = (config: GameConfig, templateUid: string) =>
	validateConfigReferencesFn({
		config: {
			...config,
			templates: config.templates?.filter((entry) => entry.uid !== templateUid),
		},
		provenance: {
			itemSourceById: new Map(),
		},
	})
		.filter(
			(entry) =>
				entry.code === "config:missing-reference" &&
				entry.reference === "template" &&
				entry.referenceId === templateUid,
		)
		.map((entry) => ({
			...entry,
			// Removal above is hypothetical: blockers describe existing references, not missing data.
			message: entry.message.replace("references missing template", "references template"),
		}));
