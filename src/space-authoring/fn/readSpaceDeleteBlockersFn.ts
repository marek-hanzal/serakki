import type { GameConfig } from "~/game-config/type/GameConfig";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";

/** Studio and MCP use the canonical reference traversal, including every outcome owner. */
export const readSpaceDeleteBlockersFn = (config: GameConfig, spaceUid: string) => {
	const spaces = config.spaces.filter((entry) => entry.uid !== spaceUid);
	const originalIndexByUid = new Map(
		config.spaces.map(({ uid }, index) => [
			uid,
			index,
		]),
	);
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
			(entry) =>
				entry.code === "config:missing-reference" &&
				entry.reference === "space" &&
				entry.referenceId === spaceUid,
		)
		.map((entry) => {
			const owner =
				entry.path[0] === "spaces" && typeof entry.path[1] === "number"
					? spaces[entry.path[1]]
					: undefined;
			const originalIndex =
				owner === undefined ? undefined : originalIndexByUid.get(owner.uid);
			return {
				...entry,
				// Hypothetical deletion shifts array indices; links resolve against the original publication.
				path:
					originalIndex === undefined
						? entry.path
						: [
								"spaces",
								originalIndex,
								...entry.path.slice(2),
							],
				message: entry.message.replace("references missing space", "references space"),
			};
		});
};
