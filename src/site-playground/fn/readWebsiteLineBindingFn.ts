import { WebsiteStartProductionUid } from "~/site-playground/constant/WebsiteStartProductionUid";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readWebsiteSpaceFn } from "~/site-playground/fn/readWebsiteSpaceFn";

/** One named Space, root Item and started Line drive the production scene. */
export const readWebsiteLineBindingFn = (config: GameConfigSchema.Type) => {
	const space = readWebsiteSpaceFn(config, "line");
	const owner = config.items.line;
	if (space === undefined || owner === undefined) return undefined;
	const starts =
		owner.production?.lines.filter(({ uid }) => uid === WebsiteStartProductionUid) ?? [];
	const [production] = starts;
	if (production === undefined || starts.length !== 1) return undefined;
	if (space.board.filter(({ itemUid }) => itemUid === owner.uid).length !== 1) return undefined;
	return {
		boardUid: space.uid,
		itemUid: owner.uid,
		startProductionUid: production.uid,
	};
};
