import { timeConditions } from "~test/condition/support/timeConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const target = {
	ownerItemId: "owner",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "work",
	}),
	inputIndex: 0,
};

export const createConfigFn = (
	quantity: number,
	mode: "consume" | "reserve" = "consume",
	maxQueueSize = 3,
) => {
	const base = createJobTestConfig(maxQueueSize, 2_000);
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			forge: {
				...timeConditions,
				...base.items.forge,
				lines: [],
				production: {
					maxQueueSize,
					lines: [
						{
							uid: "work",
							line: {
								...base.items.forge.production!.lines[0].line,
								uid: "work",
								input: [
									{
										type: "materials",
										mode,
										quantity,
										query: {
											distance: "far",
											selector: {
												type: "item",
												itemUid: "water",
											},
										},
									},
								],
							},
							runtimeMs: 2000,
							default: false,
							ui: "default",
						},
					],
				},
			},
		},
	});
};

export const spawnOwnerFx = () =>
	spawnItemFx({
		id: target.ownerItemId,
		itemUid: "forge",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 0,
				y: 0,
			},
		},
	});

export const spawnWaterFx = (id: string, x = 1) =>
	spawnItemFx({
		id,
		itemUid: "water",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x,
				y: 0,
			},
		},
	});
