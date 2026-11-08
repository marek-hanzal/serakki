import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { describe, expect, it } from "vitest";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { FormValues } from "~/item-authoring/type/FormValues";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createItemAuthoringValidatorFn } from "~/item-authoring/fn/createItemAuthoringValidatorFn";
import { createFormSchema } from "~/item-authoring/schema/createFormSchema";
import {
	createProducerItem,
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
		const material = createSimpleItem("timber");
		const producer = createProducerItem({
			id: "sawmill",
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
		const schema = createFormSchema(project, producer.uid);
		const values = readFormValues(producer);
		const { outcome } = producer.production!.lines[0];
		expect(schema.safeParse(values).success).toBe(true);

		const result = schema.safeParse({
			...values,
			interval: [
				{
					uid: "interval",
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
			...studioTestConfig.items.water,
			counters: [
				{
					uid: "stock",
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
					uid: "stock",
					title: "Stock",
				},
			],
			items: {
				...studioTestConfig.items,
				water,
				actor: {
					...studioTestConfig.items.water,
					uid: "actor",
					interactions: [
						{
							uid: "contact",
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
										counterUid: "stock",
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
				uid: "stock",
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
