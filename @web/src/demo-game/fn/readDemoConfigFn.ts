import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

/** Each embedded surface chooses its starting Space from the packed definitions. */
export const readDemoConfigFn = (
	config: GameConfigSchema.Type,
	spaceUid: number,
): GameConfigSchema.Type => {
	return {
		...config,
		start: {
			timeOfDayMs: config.start.timeOfDayMs,
			currentSpaceUid: spaceUid,
		},
	};
};
