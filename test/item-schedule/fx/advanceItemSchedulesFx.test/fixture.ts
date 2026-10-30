import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createClockConfig } from "../clockSchedule.test/fixture";

export const spawnFx = (
	id: string,
	itemUid: string,
	x: number,
	space = readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
) =>
	spawnItemFx({
		id,
		itemUid,
		location: {
			scope: "board",
			space,
			position: {
				x,
				y: 0,
			},
		},
	});

const materialLine = createLine({
	uid: "pulse",
	trigger: "clock-interval",
	input: [
		{
			type: "materials",
			mode: "consume",
			quantity: {
				min: 1,
				max: 1,
			},
			query: {
				distance: "far",
				selector: {
					type: "item",
					itemUid: "permit",
				},
			},
		},
	],
});

export const createPulseConfigFn = (source: Partial<ItemSchema.Type>) => {
	const base = createClockConfig({
		lines: [
			materialLine,
		],
		interval: {
			intervalMs: 100,
		},
	});
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			permit: {
				...base.items.permit,
				...source,
			},
			result: {
				...base.items.result,
				lifetime: {
					durationMs: 1000,
					enable: true,
					rules: [],
				},
			},
		},
	});
};
