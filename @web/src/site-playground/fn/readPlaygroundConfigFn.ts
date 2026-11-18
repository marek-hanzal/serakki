import type { CompiledGameConfigSchema } from "~/game-config/schema/CompiledGameConfigSchema";

/** Each embedded surface starts one authored Space; gameplay definitions remain packed truth. */
export const readPlaygroundConfigFn = (
	config: CompiledGameConfigSchema.Type,
	spaceUid: number,
): CompiledGameConfigSchema.Type => {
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
