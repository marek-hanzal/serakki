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
		const values = readFormValues({
			...producer,
			lines: [
				{
					...producer.production!.lines[0].line,
					uid: "line:timer",
				},
			],
		});
		expect(schema.safeParse(values).success).toBe(true);

		const result = schema.safeParse({
			...values,
			interval: {
				intervalMs: 1000,
				lines: [
					{
						lineUid: "line:timer",
						weight: 1,
					},
				],
			},
			lifetime: {
				durationMs: 1000,
				lines: [
					{
						lineUid: "line:timer",
						weight: 1,
					},
				],
			},
		});
		expect(result.success).toBe(true);
	});
});
