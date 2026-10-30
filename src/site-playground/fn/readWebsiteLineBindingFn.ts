import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readWebsiteSpaceFn } from "~/site-playground/fn/readWebsiteSpaceFn";

/** One named Space, root Item and started Line drive the production scene. */
export const readWebsiteLineBindingFn = (config: GameConfigSchema.Type) => {
	const space = readWebsiteSpaceFn(config, "line");
	const owner = config.items.line;
	const line = owner?.lines?.find(({ uid }) => uid === "line-start");
	if (space === undefined || owner === undefined || line === undefined) return undefined;
	if (space.board.filter(({ itemUid }) => itemUid === owner.uid).length !== 1) return undefined;
	return {
		boardUid: space.uid,
		itemUid: owner.uid,
		startLineUid: line.uid,
	};
};
