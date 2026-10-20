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
});
