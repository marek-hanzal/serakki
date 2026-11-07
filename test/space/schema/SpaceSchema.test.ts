import { timeConditions } from "~test/condition/support/timeConditions";
import { expect, it } from "vitest";
import { SpaceSchema } from "~/space/schema/SpaceSchema";

const space = SpaceSchema.parse({
	uid: "space",
	title: "Space",
	atmosphereUid: "off",
	width: 5,
	height: 5,
	board: [],
});

it("rejects Item-only Rules in dormant Space Conditions", () => {
	const result = SpaceSchema.safeParse({
		...space,
		conditions: [
			...timeConditions.conditions,
			{
				uid: "condition:" + "item-context",
				title: "Unused",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: "item-context",
					title: "Unused",
					children: [
						{
							type: "in-space",
							spaceUid: "space",
							not: false,
						},
					],
					not: false,
				},
			},
		],
	});
	expect(result.success).toBe(false);
	if (result.success) throw new Error("Item-only Space context was admitted.");
	expect(result.error.issues.map(({ path }) => path)).toEqual(
		expect.arrayContaining([
			[
				"conditions",
				2,
				"root",
				"children",
				0,
			],
		]),
	);
});

it("requires an explicitly supplied Space origin to be enabled", () => {
	const source = {
		...space,
		origin: {
			x: 2,
			y: 2,
		},
		mask: [
			{
				x: 2,
				y: 2,
			},
		],
	};
	const result = SpaceSchema.safeParse(source);
	expect(result.success).toBe(false);
	if (result.success) throw new Error("Masked explicit Space origin was admitted.");
	expect(result.error.issues).toContainEqual(
		expect.objectContaining({
			path: [
				"origin",
			],
		}),
	);
	expect(
		SpaceSchema.parse({
			...source,
			origin: {
				x: 2,
				y: 1,
			},
		}).origin,
	).toEqual({
		x: 2,
		y: 1,
	});
});
