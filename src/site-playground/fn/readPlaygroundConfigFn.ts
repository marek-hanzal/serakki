import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

/** Each embedded surface starts one authored Space; gameplay definitions remain packed truth. */
export const readPlaygroundConfigFn = (
	config: GameConfigSchema.Type,
	spaceUid: string,
): GameConfigSchema.Type => {
	return {
		...config,
		start: {
			time: config.start.time,
			currentSpaceUid: spaceUid,
			initialSpaceUids: [
				spaceUid,
			],
		},
	};
};
