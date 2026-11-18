import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	createLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { ClockTestUids as U, createClockConfig } from "../clockSchedule.test/fixture";

const pulseLine = {
	...createLine({
		uid: U.pulse,
		outcome: createOutput([
			{
				itemUid: U.result,
			},
		]),
	}),
};

export const createPulseConfigFn = (source: Partial<ItemSchema.Type>) => {
	const base = createClockConfig({
		production: undefined,
		interval: [
			{
				uid: U.interval,
				intervalMs: 100,
				...(pulseLine.outcome ?? {
					type: "sequence",
					outcome: [],
				}),
				available: U.permitCondition,
			},
		],
	});
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[U.permit]: {
				...base.items[U.permit],
				...source,
			},
			[U.result]: {
				...base.items[U.result],
				interval: [
					{
						uid: U.resultPhase,
						intervalMs: 1000,
						type: "sequence",
						outcome: [],
					},
				],
			},
		},
	});
};
