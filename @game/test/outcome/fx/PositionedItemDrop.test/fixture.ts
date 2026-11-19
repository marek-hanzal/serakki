import type { z } from "zod";
import {
	createInteractionTestConfig,
	InteractionTestUids as U,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";

export { tableFn };

export const dropFn = (quantity = 1) =>
	({
		subject: "item" as const,
		type: "item",
		itemUid: U.source,
		quantity: {
			min: quantity,
			max: quantity,
		},
		placement: "drop",
		target: {
			type: "position",
			spaceUid: U.remote,
			x: 1,
			y: 0,
		},
	}) satisfies z.infer<typeof ItemOutcomeSchema>;
export const untargetedDropFn = (quantity = 1, spaceUid: number = U.remote) => {
	const { target: _, ...spawn } = dropFn(quantity);
	return {
		...spawn,
		destination: {
			type: "space",
			spaceUid,
		},
	} satisfies z.infer<typeof ItemOutcomeSchema>;
};
export const configFn = (width = 4) =>
	createInteractionTestConfig({
		board: {
			width,
			height: 1,
		},
		rule: {
			uid: 501,
			on: "apply",
			selector: {
				type: "item",
				itemUid: U.target,
			},
			dragged: {
				type: "sequence",
				outcome: [
					{
						type: "remove",
					},
				],
			},
			receiver: {
				type: "sequence",
				outcome: [
					{
						type: "replace",
						itemUid: U.result,
					},
				],
			},
		},
	});
