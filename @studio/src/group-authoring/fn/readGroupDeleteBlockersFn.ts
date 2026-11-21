import { isMatching } from "ts-pattern";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
import type { GameConfig } from "~/game-config/type/GameConfig";

/** Membership is removed with the Group; selectors remain authored references that must be changed first. */
export const readGroupDeleteBlockersFn = (config: GameConfig, groupUid: number) =>
	validateConfigReferencesFn({
		config: {
			...config,
			groups: config.groups.filter(({ uid }) => uid !== groupUid),
		},
		provenance: {
			itemSourceById: new Map(),
		},
	}).filter(
		(entry) =>
			isMatching(
				{
					code: "config:missing-reference",
					reference: "group",
					referenceId: groupUid,
				},
				entry,
			) &&
			// Item.groups is deliberately removed by the same deletion; only consumers block it.
			!(entry.path[0] === "items" && entry.path[2] === "groups"),
	);
