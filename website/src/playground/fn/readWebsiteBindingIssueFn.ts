import { readWebsiteTemplateFn, type WebsiteBoardSlot } from "./readWebsiteTemplateFn";
import { readWebsiteLineBindingFn } from "./readWebsiteLineBindingFn";
import { readWebsiteDiscoveryFn, type WebsiteDiscoverySlot } from "./readWebsiteDiscoveryFn";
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
				readonly slot: WebsiteDiscoverySlot;
		  },
): string | undefined => {
	if (target.kind === "discovery")
		return readWebsiteDiscoveryFn(playground.config, target.slot) === undefined
			? `Discovery "${target.slot}": expected exactly one Item with this Title. Fix it in Serakki Web → Items.`
			: undefined;

	if (target.kind === "board")
		return readWebsiteTemplateFn(playground.config, target.slot) === undefined
			? `Template “${target.slot}”: expected exactly one Template with this name. Fix its title in the Editor.`
			: undefined;
	return readWebsiteLineBindingFn(playground.config) === undefined
		? "Production: name one Template “line”, place Item UID “line” exactly once, and give it Line UID “line-start”. Fix it in the Editor."
		: undefined;
};
