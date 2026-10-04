import { readWebsiteTemplateFn, type WebsiteBoardSlot } from "./readWebsiteTemplateFn";
import { readWebsiteLineBindingFn } from "./readWebsiteLineBindingFn";
import type { WebsitePlaygroundSchema } from "../schema/WebsitePlaygroundSchema";

/** A bad authored reference belongs to its page slot, not to a replacement gameplay seed. */
export const readWebsiteBindingIssueFn = (
	playground: WebsitePlaygroundSchema.Type,
	target:
		| {
				readonly kind: "board";
				readonly slot: WebsiteBoardSlot;
		  }
		| {
				readonly kind: "lines";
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
	if (target.kind === "board")
		return readWebsiteTemplateFn(playground.config, target.slot) === undefined
			? `Template “${target.slot}”: expected exactly one Template with this name. Fix its title in the Editor.`
			: undefined;
	return readWebsiteLineBindingFn(playground.config) === undefined
		? "Production: name one Template “line”, place Item UID “line” exactly once, and give it Line UID “line-start”. Fix it in the Editor."
		: undefined;
};
