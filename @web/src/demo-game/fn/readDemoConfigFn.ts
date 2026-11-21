import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

/** Each embedded surface starts one authored Space; gameplay definitions remain packed truth. */
export const readDemoConfigFn = (
	config: GameConfigSchema.Type,
	spaceUid: number,
): GameConfigSchema.Type => {
	return {
		...config,
		start: {
			timeOfDayMs: config.start.timeOfDayMs,
			currentSpaceUid: spaceUid,
			initialSpaceUids: [
				spaceUid,
			],
		},
	};
};
