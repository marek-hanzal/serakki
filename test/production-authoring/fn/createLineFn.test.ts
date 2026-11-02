import { expect, it } from "vitest";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createLineFn } from "~/production-authoring/fn/createLineFn";

it("binds new Lines to authored constant truth without trusting titles or creating missing definitions", () => {
	const catalog: Pick<ItemSchema.Type, "conditions"> = {
		conditions: [
			{
				uid: "false-condition",
				title: "Always",
				ruleSets: [
					{
						uid: "inverted",
						title: "Shared fact",
						rules: [
							{
								type: "constant",
								value: true,
								not: true,
							},
						],
						not: false,
					},
				],
			},
			{
				uid: "true-condition",
				title: "Never",
				ruleSets: [
					{
						uid: "inverted",
						title: "Shared fact",
						rules: [
							{
								type: "constant",
								value: true,
								not: true,
							},
						],
						not: true,
					},
				],
			},
		],
	};
	const line = createLineFn("Cook", "", "cook", catalog);
	expect(line).toMatchObject({
		enable: "true-condition",
		disable: "false-condition",
	});

	const empty: Pick<ItemSchema.Type, "conditions"> = {
		conditions: [],
	};
	expect(createLineFn("Cook", "", "cook", empty)).toMatchObject({
		enable: "",
		disable: "",
	});
	expect(empty).toEqual({
		conditions: [],
	});
});
