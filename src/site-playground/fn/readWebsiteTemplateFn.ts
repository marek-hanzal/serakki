import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

import { websiteBoardSlots } from "~/site-playground/constant/websiteBoardSlots";

export const readWebsiteTemplateFn = (
	config: GameConfigSchema.Type,
	name: websiteBoardSlots | "line",
) => {
	const templates = config.templates?.filter(({ title }) => title === name) ?? [];
	return templates.length === 1 ? templates[0] : undefined;
};
