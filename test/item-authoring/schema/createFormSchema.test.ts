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
					mode: "consume",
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
			interval: {
				intervalMs: 1000,
				lines: [
					{
						...timerLine,
						uid: "line:interval",
						weight: 1,
					},
				],
			},
			lifetime: {
				durationMs: 1000,
				lines: [
					{
						...timerLine,
						uid: "line:lifetime",
						weight: 1,
					},
				],
			},
		});
		expect(result.success).toBe(true);
	});
	it.each([
		"timer",
		"condition",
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
			query: {
				selector: {
					type: "item",
					itemUid: water.uid,
				},
				distance: "any",
			},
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
							...(use === "timer"
								? {
										interval: {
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
									}
								: {
										conditions: [
											{
												uid: "space:stock",
												title: "Has stock",
												root: {
													type: "group" as const,
													operator: "and" as const,
													uid: "space:stock:rules",
													title: "Stock rule",
													not: false,
													children: [
														{
															type: "counter",
															target,
															counterUid: "stock",
															min: 1,
															minInclusive: true,
															maxInclusive: true,
															not: false,
														},
													],
												},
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
