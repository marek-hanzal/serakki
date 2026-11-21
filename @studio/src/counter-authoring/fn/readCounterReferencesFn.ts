import { isMatching } from "ts-pattern";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
import type { GameConfig } from "~/game-config/type/GameConfig";

/** Every authored reference that would dangle without the Counter; each one blocks its deletion. */
export const readCounterReferencesFn = (config: GameConfig, counterUid: number) =>
	validateConfigReferencesFn({
		config: {
			...config,
			counters: config.counters.filter(({ uid }) => uid !== counterUid),
		},
		provenance: {
			itemSourceById: new Map(),
		},
	}).filter((entry) =>
		isMatching(
			{
				code: "config:missing-reference",
				reference: "counter",
				referenceId: counterUid,
			},
			entry,
		),
	);
