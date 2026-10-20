import type { websiteBoardSlots as WebsiteBoardSlot } from "~/site-playground/constant/websiteBoardSlots";
import type { websiteDiscoverySlots as WebsiteDiscoverySlot } from "~/site-playground/constant/websiteDiscoverySlots";
import type { WebsitePlaygroundSchema } from "~/site-playground/schema/WebsitePlaygroundSchema";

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
		return playground.discoveries[target.slot] === undefined
			? `Discovery "${target.slot}": expected exactly one Item with this Title. Fix it in Serakki Web → Items.`
			: undefined;

	if (target.kind === "board")
		return playground.boards[target.slot] === undefined
			? `Template “${target.slot}”: expected exactly one Template with this name. Fix its title in the Editor.`
			: undefined;
	return playground.production === undefined
		? "Production: name one Template “line”, place Item UID “line” exactly once, and give it Line UID “line-start”. Fix it in the Editor."
		: undefined;
};
