import { constantConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	createLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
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

const pulseLine = {
	...createLine({
		uid: "pulse",
		outcome: createOutput([
			{
				itemUid: "result",
			},
		]),
	}),
	enable: "condition:clock:permit",
};

export const createPulseConfigFn = (source: Partial<ItemSchema.Type>) => {
	const base = createClockConfig({
		production: undefined,
		lines: [
			pulseLine,
		],
		interval: {
			intervalMs: 100,
			lines: [
				{
					lineUid: "pulse",
					weight: 1,
				},
			],
		},
	});
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			permit: {
				...constantConditions,
				...base.items.permit,
				...source,
			},
			result: {
				...constantConditions,
				...base.items.result,
				lifetime: {
					durationMs: 1000,
					lines: [],
				},
			},
		},
	});
};
