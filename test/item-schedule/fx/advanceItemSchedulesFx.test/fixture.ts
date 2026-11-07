import { timeConditions } from "~test/condition/support/timeConditions";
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
};

export const createPulseConfigFn = (source: Partial<ItemSchema.Type>) => {
	const base = createClockConfig({
		production: undefined,
		interval: [
			{
				uid: "interval",
				intervalMs: 100,
				...(pulseLine.outcome ?? {
					type: "sequence",
					outcome: [],
				}),
				available: "condition:clock:permit",
			},
		],
	});
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			permit: {
				...timeConditions,
				...base.items.permit,
				...source,
			},
			result: {
				...timeConditions,
				...base.items.result,
				interval: [
					{
						uid: "phase",
						intervalMs: 1000,
						type: "sequence",
						outcome: [],
					},
				],
			},
		},
	});
};
