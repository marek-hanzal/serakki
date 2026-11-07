import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { describe, expect, it } from "vitest";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { FormValues } from "~/item-authoring/type/FormValues";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createItemAuthoringValidatorFn } from "~/item-authoring/fn/createItemAuthoringValidatorFn";
import { readReferencedCounterUidsFn } from "~/item-authoring/fn/readReferencedCounterUidsFn";
import { createFormSchema } from "~/item-authoring/schema/createFormSchema";
import {
	createProducerItem,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

const readFormValues = (item: ItemSchema.Type): FormValues => ({
	...item,
	counters: item.counters ?? [],
	reactions: item.reactions ?? [],
	description: item.description ?? "",
	keywords: item.keywords ?? "",
});

describe("createFormSchema", () => {
	it("admits independent material recipes for Production and immediate timers at Save", () => {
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
		const { title, description, input, outcome } = producer.production!.lines[0];
		const timerLine = {
			title,
			description,
			input,
			outcome,
		};
		expect(schema.safeParse(values).success).toBe(true);

		const result = schema.safeParse({
			...values,
			interval: [
				{
					uid: "interval",
					intervalMs: 1000,
					lines: [
						{
							...timerLine,
							uid: "line:interval",
							weight: 1,
						},
					],
				},
				{
					uid: "phase",
					intervalMs: 1000,
					lines: [
						{
							...timerLine,
							uid: "line:lifetime",
							weight: 1,
						},
					],
				},
			],
		});
		expect(result.success).toBe(true);
	});
	it.each([
		"input",
		"outcome",
	] as const)("blocks removal of a Counter used by a Space %s", (use) => {
		const water = {
			...studioTestConfig.items.water,
			counters: [
				{
					uid: "stock",
					title: "Stock",
					initial: 1,
					min: 0,
					max: 1,
				},
			],
		};
		const target = {
			type: "query",
			itemUid: water.uid,
			distance: "any",
		} as const;
		const config = prepareGameConfigFn({
			...studioTestConfig,
			items: {
				...studioTestConfig.items,
				water,
			},
			spaces: studioTestConfig.spaces.map((space, index) =>
				index === 0
					? {
							...space,
							...(use === "input"
								? {
										interval: [
											{
												uid: "interval",
												intervalMs: 100,
												lines: [
													{
														weight: 1,
														uid: "space:stock",
														title: "Spend stock",
														input: [
															{
																type: "counter",
																target,
																counterUid: "stock",
																cost: 1,
															},
														],
													},
												],
											},
										],
									}
								: {
										interval: [
											{
												uid: "interval",
												intervalMs: 100,
												type: "sequence",
												outcome: [
													{
														type: "counter",
														target,
														counterUid: "stock",
														delta: 1,
													},
												],
											},
										],
									}),
						}
					: space,
			),
		});
		const validate = createItemAuthoringValidatorFn(config);
		expect([
			...readReferencedCounterUidsFn(config, readFormValues(water)),
		]).toEqual([
			"stock",
		]);
		expect(validate(water)).toEqual([]);
		expect(
			validate({
				...water,
				counters: [],
			}),
		).toEqual([
			expect.objectContaining({
				path: [
					"counters",
				],
				message: expect.stringContaining("stock"),
			}),
		]);
	});
});
