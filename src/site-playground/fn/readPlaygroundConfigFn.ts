import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

/** Each embedded surface starts one authored Template; gameplay definitions remain packed truth. */
export const readPlaygroundConfigFn = (
	config: GameConfigSchema.Type,
	templateUid: string,
): GameConfigSchema.Type => {
	const template = config.templates?.find((entry) => entry.uid === templateUid);
	return {
		...config,
		meta: {
			...config.meta,
			board:
				template === undefined
					? config.meta.board
					: {
							width: template.width,
							height: template.height,
						},
		},
		start: {
			time: config.start.time,
			currentSpace: 0,
			spaces: [
				{
					space: 0,
					templateUid,
				},
			],
		},
	};
};
