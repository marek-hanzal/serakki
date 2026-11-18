import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

import { websiteDiscoverySlots } from "~web/site-playground/constant/websiteDiscoverySlots";

export const readWebsiteDiscoveryFn = (
	config: GameConfigSchema.Type,
	slot: websiteDiscoverySlots,
) => {
	const items = Object.values(config.items).filter((item) => item.title === slot);
	return items.length === 1 ? items[0] : undefined;
};
