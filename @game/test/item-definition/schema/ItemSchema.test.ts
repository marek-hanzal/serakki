import { expect, it } from "vitest";

import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	createLine,
	createProducerItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

const Uids = {
	owner: 101,
	ownerLine: 602,
	secondLine: 603,
} as const;

it("requires exactly one recipe for Action presentation or trigger while Production keeps explicit choice", () => {
	const owner = createProducerItem({
		uid: Uids.owner,
		lines: [
			createLine({
				uid: Uids.ownerLine,
			}),
		],
	});
	const lines = [
		...(owner.production?.lines ?? []),
		createLine({
			uid: Uids.secondLine,
		}),
	];
	for (const invalid of [
		{
			...owner,
			ui: "action",
			production: undefined,
		},
		{
			...owner,
			trigger: "action",
			production: {
				lines,
			},
		},
	]) {
		const parsed = ItemSchema.safeParse(invalid);
		expect(parsed.success).toBe(false);
		expect(parsed.error?.issues.map(({ path }) => path)).toEqual([
			[
				"production",
				"lines",
			],
		]);
	}
	expect(
		ItemSchema.safeParse({
			...owner,
			ui: "action",
			trigger: "action",
		}).success,
	).toBe(true);
	expect(
		ItemSchema.safeParse({
			...owner,
			production: {
				lines,
			},
		}).success,
	).toBe(true);
});
