import { describe, expect, it } from "vitest";

import { createDraftFn } from "~/item-authoring/fn/createDraftFn";
import { FormSchema } from "~/item-authoring/schema/FormSchema";

describe("FormSchema", () => {
	it.each([
		{
			name: "unfinished positioned drop",
			space: 0,
			position: {
				x: 1,
				y: Number.NaN,
			},
			quantity: {
				min: 1,
				max: 1,
			},
			field: [
				"position",
				"y",
			],
		},
		{
			name: "unfinished local quantity",
			space: undefined,
			position: undefined,
			quantity: {
				min: Number.NaN,
				max: 1,
			},
			field: [
				"quantity",
				"min",
			],
		},
	])(
		"reports only the represented fields of an $name through nested outcome unions",
		({ space, position, quantity, field }) => {
			const item = createDraftFn({
				resourceUid: "base",
				uid: "origin-draft",
			});
			const result = FormSchema.safeParse({
				...item,
				title: "Origin draft",
				description: "",
				artwork: {
					scale: 1,
					default: [
						"base",
						"",
					],
				},
				lines: [
					{
						uid: "produce",
						title: "Produce",
						runtimeMs: 0,
						input: [],
						rules: [],
						outcome: [
							{
								rules: [],
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "item",
												itemUid: "ore",
												quantity,
												placement: "drop",
												space,
												position,
												rules: [],
											},
										],
									},
								],
							},
						],
					},
				],
			});
			expect(result.success).toBe(false);
			if (result.success) return;
			expect(result.error.issues.map(({ path }) => path)).toEqual([
				[
					"lines",
					0,
					"outcome",
					0,
					"roll",
					0,
					"outcome",
					0,
					...field,
				],
			]);
		},
	);

	it.each([
		0.24,
		1.01,
		Number.NaN,
		Number.POSITIVE_INFINITY,
	])("rejects an invalid authored scale %s at its form field", (scale) => {
		const item = createDraftFn({
			resourceUid: "base",
			uid: "item-form-scale",
		});
		const result = FormSchema.safeParse({
			...item,
			description: "",
			title: "Item title",
			artwork: {
				scale,
				default: [
					"base",
					"",
				],
			},
		});
		expect(result.success).toBe(false);
		if (result.success) return;
		expect(result.error.issues).toEqual([
			expect.objectContaining({
				path: [
					"artwork",
					"scale",
				],
			}),
		]);
	});

	it("omits a blank optional item description", () => {
		const item = createDraftFn({
			resourceUid: "base",
			uid: "item-form-description",
		});

		expect(
			FormSchema.parse({
				...item,
				description: "   ",
				title: "Item title",
				artwork: {
					scale: 0.8,
					default: [
						"base",
						"",
					],
				},
			}),
		).not.toHaveProperty("description");
	});

	it("preserves authored scale while omitting empty optional artwork slots", () => {
		const item = createDraftFn({
			resourceUid: "base",
			uid: "item-form-artwork",
		});

		expect(
			FormSchema.parse({
				...item,
				description: "Item description",
				title: "Item title",
				artwork: {
					scale: 0.65,
					default: [
						"base",
						"",
					],
				},
			}).artwork,
		).toEqual({
			scale: 0.65,
			default: [
				"base",
			],
		});
	});
});
