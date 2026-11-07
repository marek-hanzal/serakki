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

it("rejects Item-only requirements, payments and Outcomes even when the timer candidate cannot run", () => {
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
		interval: [
			{
				uid: "interval",
				intervalMs: 100,
				lines: [
					{
						uid: "unused",
						title: "Unused",
						input: [
							{
								type: "counter",
								target: {
									type: "self",
								},
								counterUid: "energy",
								cost: 1,
							},
						],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "item",
													subject: "self",
													placement: "drop",
												},
											],
										},
									],
								},
							],
						},
					},
				].map((line) => ({
					...line,
					weight: 1,
				})),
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
			[
				"interval",
				0,
				"lines",
				0,
				"input",
				0,
				"target",
			],
			[
				"interval",
				0,
				"lines",
				0,
				"outcome",
				"sets",
				0,
				"roll",
				0,
				"outcome",
				0,
			],
		]),
	);
});

it("requires an explicit enabled origin when an active Space's geometric center is masked", () => {
	const source = {
		...space,
		mask: [
			{
				x: 2,
				y: 2,
			},
		],
		interval: [
			{
				uid: "interval",
				intervalMs: 100,
				lines: [],
			},
		],
	};
	const result = SpaceSchema.safeParse(source);
	expect(result.success).toBe(false);
	if (result.success) throw new Error("Masked default Space origin was admitted.");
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
