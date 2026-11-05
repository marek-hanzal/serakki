import { WebsiteStartProductionUid } from "~/site-playground/constant/WebsiteStartProductionUid";
import type { websiteBoardSlots as WebsiteBoardSlot } from "~/site-playground/constant/websiteBoardSlots";
import type { websiteDiscoverySlots as WebsiteDiscoverySlot } from "~/site-playground/constant/websiteDiscoverySlots";
import type { WebsitePlaygroundSchema } from "~/site-playground/schema/WebsitePlaygroundSchema";
import { match } from "ts-pattern";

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
): string | undefined =>
	match(target)
		.with(
			{
				kind: "discovery",
			},
			({ slot }) =>
				playground.discoveries[slot] === undefined
					? `Discovery "${slot}": expected exactly one Item with this Title. Fix it in Serakki Web → Items.`
					: undefined,
		)
		.with(
			{
				kind: "board",
			},
			({ slot }) =>
				playground.boards[slot] === undefined
					? `Space “${slot}”: expected exactly one Space with this name. Fix its title in the Studio.`
					: undefined,
		)
		.with(
			{
				kind: "lines",
			},
			() =>
				playground.production === undefined
					? `Production: name one Space “line”, place Item UID “line” exactly once, and give it Production Line UID “${WebsiteStartProductionUid}”. Fix it in the Studio.`
					: undefined,
		)
		.exhaustive();
