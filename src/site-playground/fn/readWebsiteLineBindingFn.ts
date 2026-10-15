import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readWebsiteTemplateFn } from "~/site-playground/fn/readWebsiteTemplateFn";

/** One named Template, root Item and started Line drive the production scene. */
export const readWebsiteLineBindingFn = (config: GameConfigSchema.Type) => {
	const template = readWebsiteTemplateFn(config, "line");
	const owner = config.items.line;
	const line = owner?.lines?.find(({ uid }) => uid === "line-start");
	if (template === undefined || owner === undefined || line === undefined) return undefined;
	if (template.board.filter(({ itemUid }) => itemUid === owner.uid).length !== 1)
		return undefined;
	return {
		boardUid: template.uid,
		itemUid: owner.uid,
		startLineUid: line.uid,
	};
};
