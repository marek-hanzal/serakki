import { expect, it } from "vitest";
import { readShadowFillFn } from "~/lighting/fn/readShadowFillFn";

// Artwork replacement must not turn one physical lamp into competing light.
it("keeps local fill stable while one emitter blends artwork faces", () => {
	const source = {
		id: "lamp:1",
		ownerId: "lamp",
		x: 0,
		y: 0,
		color: 0xffffff,
		intensity: 1,
		radius: 5,
		saturation: 1,
	};
	const input = {
		x: 0,
		y: 0,
		ambient: {
			color: 0xffffff,
			intensity: 0,
		},
		capacity: 1,
	};
	const whole = [
		source,
	];
	const blending = [
		{
			...source,
			intensity: 0.5,
		},
		{
			...source,
			id: "lamp:2",
			intensity: 0.5,
		},
	];
	const sourceOwnerId = "lamp";
	expect(
		readShadowFillFn({
			...input,
			sources: whole,
		}).get(sourceOwnerId),
	).toBe(0);
	expect(
		readShadowFillFn({
			...input,
			sources: blending,
		}).get(sourceOwnerId),
	).toBe(0);
	const other = {
		...source,
		id: "other:1",
		ownerId: "other",
		intensity: 0.5,
	};
	expect(
		readShadowFillFn({
			...input,
			sources: [
				...blending,
				other,
			],
		}).get(sourceOwnerId),
	).toBe(
		readShadowFillFn({
			...input,
			sources: [
				...whole,
				other,
			],
		}).get(sourceOwnerId),
	);
});
