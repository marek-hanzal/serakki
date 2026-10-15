import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

/** Exact Item titles select the four slots; description and Artwork stay authored together. */
export const websiteDiscoverySlots = [
	"discovery-01",
	"discovery-02",
	"discovery-03",
	"discovery-04",
] as const;
export type WebsiteDiscoverySlot = (typeof websiteDiscoverySlots)[number];

export const readWebsiteDiscoveryFn = (
	config: GameConfigSchema.Type,
	slot: WebsiteDiscoverySlot,
) => {
	const items = Object.values(config.items).filter((item) => item.title === slot);
	return items.length === 1 ? items[0] : undefined;
};
