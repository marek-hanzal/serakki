import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const target = {
	ownerItemId: "owner",
	productionUid: "work",
	inputIndex: 0,
};

export const createConfigFn = (quantity: number) => {
	const base = createJobTestConfig(2_000);
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			forge: {
				...timeConditions,
				...base.items.forge,

				production: {
					lines: [
						{
							...base.items.forge.production!.lines[0],
							input: [
								{
									type: "materials",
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
							uid: "work",
							runWhile: undefined,
							runtimeMs: 2000,
							ui: "default",
						},
						{
							uid: "small",
							title: "Small recipe",
							input: [
								{
									type: "materials",
									quantity: 1,
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: "water",
										},
									},
								},
							],
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 2000,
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
