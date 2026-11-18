import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readWebsiteSpaceFn } from "~web/site-playground/fn/readWebsiteSpaceFn";

/** One named Space, root Item and started Line drive the production scene. */
export const readWebsiteLineBindingFn = (config: GameConfigSchema.Type) => {
	const space = readWebsiteSpaceFn(config, "line");
	const owners = Object.values(config.items).filter(({ title }) => title === "Healing workshop");
	const owner = owners.length === 1 ? owners[0] : undefined;
	if (space === undefined || owner === undefined) return undefined;
	const starts = owner.production?.lines.filter(({ title }) => title === "Cure the bear") ?? [];
	const [production] = starts;
	if (production === undefined || starts.length !== 1) return undefined;
	if (space.board.filter(({ itemUid }) => itemUid === owner.uid).length !== 1) return undefined;
	return {
		boardUid: space.uid,
		itemUid: owner.uid,
		startProductionUid: production.uid,
	};
};
