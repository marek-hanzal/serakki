import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { MaterialQuantitySchema } from "~/production-input/schema/MaterialQuantitySchema";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createJobTestConfig } from "~test/line-execution/support/jobTestConfig";

export const target = {
	ownerItemId: "owner",
	executionUid: readLineExecutionUidFn({
		type: "production",
		uid: "work",
	}),
	inputIndex: 0,
};

export const createConfigFn = (
	quantity: MaterialQuantitySchema.Type,
	mode: "consume" | "reserve" = "consume",
	unitCost = 0,
	maxQueueSize = 3,
) => {
	const base = createJobTestConfig(maxQueueSize, 2_000);
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			forge: {
				...base.items.forge,
				lines: [
					{
						...base.items.forge.lines[0],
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
								...(unitCost === 0
									? {}
									: {
											units: {
												from: "self",
												cost: unitCost,
											},
										}),
							},
						],
					},
				],
				production: {
					maxQueueSize,
					lines: [
						{
							uid: "work",
							lineUid: "work",
							runtimeMs: 2000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
				units: {
					amount: 10,
					lines: [],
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
