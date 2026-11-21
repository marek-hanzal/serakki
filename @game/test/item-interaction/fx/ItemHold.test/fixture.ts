import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
export const HoldTestUids = {
	interaction: 501,
	charge: 502,
	pulse: 503,
	work: 504,
	presence: 505,
	both: 506,
	consume: 507,
} as const;
export const locationFn = (x: number, space: RuntimeIdSchema.Type) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
export const configFn = () =>
	createInteractionTestConfig({
		board: {
			width: 4,
			height: 1,
		},
		rule: {
			uid: HoldTestUids.interaction,
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: U.target,
			},
			dragged: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						roll: [
							{
								chance: 100,
								outcome: [
									{
										type: "remove",
									},
								],
							},
						],
					},
				],
			},
			receiver: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						roll: [
							{
								chance: 100,
								outcome: [
									{
										type: "replace",
										itemUid: U.result,
									},
								],
							},
						],
					},
				],
			},
		},
	});
