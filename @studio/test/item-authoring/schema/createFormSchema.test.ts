import {
	StudioTestUids as U,
	studioTestConfig,
} from "~test/project-authoring/support/studioTestPayload";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { describe, expect, it } from "vitest";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { FormValues } from "~studio/item-authoring/type/FormValues";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createItemAuthoringValidatorFn } from "~studio/item-authoring/fn/createItemAuthoringValidatorFn";
import { createFormSchema } from "~studio/item-authoring/schema/createFormSchema";
import {
	createProducerItem,
	createLine,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

const readFormValues = (item: ItemSchema.Type): FormValues => ({
	...item,
	counters: item.counters ?? [],
	description: item.description ?? "",
	keywords: item.keywords ?? "",
});

describe("createFormSchema", () => {
	it("admits Production materials alongside direct Interval Outcomes at Save", () => {
		const material = createSimpleItem({
			uid: 102,
			title: "timber",
		});
		const producer = createProducerItem({
			uid: 103,
			lines: [
				createLine({
					uid: 6001,
					input: [
						{
							type: "materials",
							query: {
								distance: "far",
								selector: {
									type: "item",
									itemUid: material.uid,
								},
							},
							quantity: 1,
						},
					],
				}),
			],
		});
		const project = {
			config: prepareGameConfigFn({
				...studioTestConfig,
				items: {
					[material.uid]: material,
					[producer.uid]: producer,
				},
			} satisfies GameConfigSchema.Type),
		};
		const schema = createFormSchema(project);
		const values = readFormValues(producer);
		const { outcome } = producer.production!.lines[0];
		expect(schema.safeParse(values).success).toBe(true);

		const result = schema.safeParse({
			...values,
			interval: [
				{
					uid: 6002,
					intervalMs: 1000,
					...(outcome ?? {
						type: "sequence",
						outcome: [],
					}),
				},
			],
		});
		expect(result.success).toBe(true);
	});
	it("permits removing initial equipment while catalogue interaction references remain valid", () => {
		const water = {
			...studioTestConfig.items[U.water],
			counters: [
				{
					uid: 701,
					initial: 1,
					min: 0,
					max: 1,
				},
			],
		};
		const config = prepareGameConfigFn({
			...studioTestConfig,
			counters: [
				{
					uid: 701,
					title: "Stock",
				},
			],
			items: {
				...studioTestConfig.items,
				[U.water]: water,
				[104]: {
					...studioTestConfig.items[U.water],
					uid: 104,
					conditions: [],
					interactions: [
						{
							uid: 6003,
							on: "apply",
							selector: {
								type: "item",
								itemUid: water.uid,
							},
							receiver: {
								type: "sequence",
								outcome: [
									{
										type: "counter",
										counterUid: 701,
										delta: 1,
									},
								],
							},
						},
					],
				},
			},
		});
		config.counters = [
			{
				uid: 701,
				title: "Stock",
			},
		];
		const validate = createItemAuthoringValidatorFn(config);
		expect(validate(water)).toEqual([]);
		expect(
			validate({
				...water,
				counters: [],
			}),
		).toEqual([]);
	});
});
