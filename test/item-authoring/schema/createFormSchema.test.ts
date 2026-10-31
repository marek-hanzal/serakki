import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { describe, expect, it } from "vitest";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { FormValues } from "~/item-authoring/type/FormValues";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createFormSchema } from "~/item-authoring/schema/createFormSchema";
import {
	createProducerItem,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

const createTargetPaidInput = (itemUid: string) => ({
	type: "units" as const,
	units: {
		cost: 1,
		from: "target" as const,
	},
	query: {
		distance: "close" as const,
		selector: {
			type: "item" as const,
			itemUid,
		},
	},
});

const readFormValues = (item: ItemSchema.Type): FormValues => ({
	...item,
	description: item.description ?? "",
	keywords: item.keywords ?? "",
});

describe("createFormSchema", () => {
	it("keeps a material recipe valid for Production but rejects its immediate timer binding at Save", () => {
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
					quantity: {
						min: 1,
						max: 1,
					},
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
		expect(schema.safeParse(values).success).toBe(true);

		const result = schema.safeParse({
			...values,
			interval: {
				intervalMs: 1000,
				lines: [
					{
						lineUid: "line:test",
						weight: 1,
					},
				],
			},
		});
		expect(result.success).toBe(false);
		if (result.success) return;
		expect(result.error.issues).toContainEqual(
			expect.objectContaining({
				path: [
					"interval",
					"lines",
					0,
					"lineUid",
				],
			}),
		);
	});

	it("rejects a Spend merge action after Units are disabled on its source", () => {
		const target = createSimpleItem("target");
		const source = {
			...createSimpleItem("source"),
			merge: [
				{
					action: "spend" as const,
					effect: "keep" as const,
					target: {
						type: "item" as const,
						itemUid: target.uid,
					},
				},
			],
		} satisfies ItemSchema.Type;
		const project = {
			config: prepareGameConfigFn({
				...studioTestConfig,
				items: {
					[source.uid]: source,
					[target.uid]: target,
				},
			} satisfies GameConfigSchema.Type),
		};
		const result = createFormSchema(project, source.uid).safeParse(readFormValues(source));

		expect(result.success).toBe(false);
		if (result.success) return;
		expect(result.error.issues).toContainEqual(
			expect.objectContaining({
				path: [
					"merge",
					0,
					"action",
				],
			}),
		);
	});

	it("rejects a Spend target effect when the selected item has no Units", () => {
		const target = createSimpleItem("target");
		const source = {
			...createSimpleItem("source"),
			merge: [
				{
					action: "consume" as const,
					effect: "spend" as const,
					target: {
						type: "item" as const,
						itemUid: target.uid,
					},
				},
			],
		} satisfies ItemSchema.Type;
		const project = {
			config: prepareGameConfigFn({
				...studioTestConfig,
				items: {
					[source.uid]: source,
					[target.uid]: target,
				},
			} satisfies GameConfigSchema.Type),
		};

		const result = createFormSchema(project, source.uid).safeParse(readFormValues(source));

		expect(result.success).toBe(false);
		if (result.success) return;
		expect(result.error.issues).toContainEqual(
			expect.objectContaining({
				path: [
					"merge",
					0,
					"effect",
				],
			}),
		);
	});

	it("rejects a target-paid Units that selects an item without Units", () => {
		const target = createSimpleItem("target");
		const producer = createProducerItem({
			id: "producer",
			input: [
				createTargetPaidInput(target.uid),
			],
		});
		const project = {
			config: prepareGameConfigFn({
				...studioTestConfig,
				items: {
					[target.uid]: target,
					[producer.uid]: producer,
				},
			} satisfies GameConfigSchema.Type),
		};

		const result = createFormSchema(project, producer.uid).safeParse(readFormValues(producer));

		expect(result.success).toBe(false);
		if (result.success) return;
		expect(result.error.issues).toContainEqual(
			expect.objectContaining({
				path: [
					"lines",
					0,
					"input",
					0,
					"query",
					"selector",
					"itemUid",
				],
			}),
		);
	});

	it("rejects a self-paid Units after Units are disabled on its owner", () => {
		const producer = createProducerItem({
			id: "producer",
			input: [
				{
					type: "units" as const,
					units: {
						cost: 1,
						from: "self" as const,
					},
					query: {
						distance: "self" as const,
						selector: {
							type: "item" as const,
							itemUid: "producer",
						},
					},
				},
			],
		});
		const project = {
			config: prepareGameConfigFn({
				...studioTestConfig,
				items: {
					[producer.uid]: producer,
				},
			} satisfies GameConfigSchema.Type),
		};

		const result = createFormSchema(project, producer.uid).safeParse(readFormValues(producer));

		expect(result.success).toBe(false);
		if (result.success) return;
		expect(result.error.issues).toContainEqual(
			expect.objectContaining({
				path: [
					"lines",
					0,
					"input",
					0,
					"units",
					"from",
				],
			}),
		);
	});

	it("binds an empty self-paid Units selector to its immutable owner", () => {
		const producer = {
			...createProducerItem({
				id: "draft-owner",
				input: [
					{
						type: "units" as const,
						units: {
							cost: 1,
							from: "self" as const,
						},
						query: {
							distance: "self" as const,
							selector: {
								type: "item" as const,
								itemUid: "draft-owner",
							},
						},
					},
				],
			}),
			units: {
				amount: 1,
				lines: [],
			},
		};
		const project = {
			config: prepareGameConfigFn({
				...studioTestConfig,
				items: {},
			} satisfies GameConfigSchema.Type),
		};
		const formValues = readFormValues(producer);
		const line = formValues.lines?.[0];
		const firstInput = line?.input[0];
		expect(firstInput?.type).toBe("units");
		if (line === undefined || firstInput?.type !== "units") return;
		const result = createFormSchema(project, producer.uid).safeParse({
			...formValues,
			lines: [
				{
					...line,
					input: [
						{
							...firstInput,
							query: {
								...firstInput.query,
								selector: {
									...firstInput.query.selector,
									itemUid: "",
								},
							},
						},
						...line.input.slice(1),
					],
				},
				...(formValues.lines?.slice(1) ?? []),
			],
		});

		expect(result.success).toBe(true);
		if (!result.success || !("lines" in result.data)) return;
		const input = result.data.lines?.[0]?.input[0];
		expect(input).toEqual(
			expect.objectContaining({
				query: expect.objectContaining({
					distance: "self",
					selector: expect.objectContaining({
						itemUid: producer.uid,
					}),
				}),
			}),
		);
	});
});
