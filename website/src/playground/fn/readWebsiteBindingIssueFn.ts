import type { WebsitePlaygroundSchema } from "../schema/WebsitePlaygroundSchema";

/** A bad authored reference belongs to its page slot, not to a replacement gameplay seed. */
export const readWebsiteBindingIssueFn = (
	playground: WebsitePlaygroundSchema.Type,
	target:
		| {
				readonly kind: "board";
				readonly slot: keyof WebsitePlaygroundSchema.Type["boards"];
		  }
		| {
				readonly kind: "lines";
				readonly slot: keyof WebsitePlaygroundSchema.Type["lines"];
		  }
		| {
				readonly kind: "discovery";
				readonly slot: number;
		  },
): string | undefined => {
	if (target.kind === "discovery") {
		const uid = playground.discoveries[target.slot];
		if (uid === undefined)
			return `Missing binding: discoveries.${target.slot}. Set it in Serakki Web → Introduction.`;
		return playground.config.items[uid] === undefined
			? `discoveries.${target.slot}: Item ${uid} does not exist. Fix it in Serakki Web → Introduction.`
			: undefined;
	}
	const location = `${target.kind === "board" ? "boards" : "lines"}.${target.slot}`;
	const panel = target.kind === "lines" ? playground.lines[target.slot] : undefined;
	const uid = target.kind === "board" ? playground.boards[target.slot] : panel?.boardUid;
	const template = playground.config.templates?.find((entry) => entry.uid === uid);
	if (uid === undefined)
		return `Missing binding: ${location}. Set it in Serakki Web → Introduction.`;
	if (template === undefined)
		return `${location}: Template ${uid} does not exist. Fix it in Serakki Web → Introduction.`;
	if (panel === undefined) return undefined;
	const owner = playground.config.items[panel.itemUid];
	if (owner === undefined)
		return `${location}: Item ${panel.itemUid} does not exist. Fix it in Serakki Web → Introduction.`;
	if (template.board.filter(({ itemUid }) => itemUid === panel.itemUid).length !== 1)
		return `${location}: Template ${uid} must place exactly one root Item ${panel.itemUid}. Fix that Template in the Editor.`;
	if (
		panel.onStartLineUid !== undefined &&
		!owner.lines?.some(({ uid }) => uid === panel.onStartLineUid)
	)
		return `${location}: Item ${panel.itemUid} has no Line ${panel.onStartLineUid}. Fix it in Serakki Web → Introduction.`;
	return undefined;
};
