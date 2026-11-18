import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

import { websiteBoardSlots } from "~web/site-playground/constant/websiteBoardSlots";

export const readWebsiteSpaceFn = (
	config: GameConfigSchema.Type,
	name: websiteBoardSlots | "line",
) => {
	const spaces = config.spaces?.filter(({ title }) => title === name) ?? [];
	return spaces.length === 1 ? spaces[0] : undefined;
};
