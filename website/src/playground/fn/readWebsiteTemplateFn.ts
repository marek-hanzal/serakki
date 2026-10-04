import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

/** Exact authored names are the website's slots; ambiguous names admit no session. */
export const websiteBoardSlots = [
	"home-01",
	"home-02",
	"gameplay",
	"editor",
] as const;
export type WebsiteBoardSlot = (typeof websiteBoardSlots)[number];

export const readWebsiteTemplateFn = (
	config: GameConfigSchema.Type,
	name: WebsiteBoardSlot | "line",
) => {
	const templates = config.templates?.filter(({ title }) => title === name) ?? [];
	return templates.length === 1 ? templates[0] : undefined;
};
