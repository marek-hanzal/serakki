import { expect, it } from "vitest";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { GameClock } from "~/game-time/constant/GameClock";

const frame = {
	maxBrightness: 1,
	bloom: 0,
	saturation: 1,
	board: {
		color: "#FFFFFF",
		intensity: 1,
	},
	items: {
		color: "#FFFFFF",
		intensity: 1,
	},
};

/** Phases at the given hours with the given incoming blends in hours. */
const issuesFn = (
	...phases: readonly (readonly [
		hour: number,
		blendHours: number,
	])[]
) =>
	AtmosphereLightingSchema.safeParse({
		shadowCapacity: 1,
		phases: phases.map(([hour, blendHours], index) => ({
			uid: index + 1,
			title: `Phase ${index}`,
			timeOfDayMs: hour * GameClock.HourMs,
			frame,
			blend: {
				durationMs: blendHours * GameClock.HourMs,
			},
		})),
	}).error?.issues.map(({ path }) => path.join("."));

// Studio admits timeline edits unchecked; this refinement alone rejects an invalid daily loop.
it("requires unique ascending phase times and blends that fit after the preceding phase", () => {
	expect(
		issuesFn(
			[
				2,
				4,
			],
			[
				12,
				10,
			],
		),
	).toBeUndefined();
	// A blend may fill the whole gap, including the gap across midnight.
	expect(
		issuesFn(
			[
				2,
				14,
			],
			[
				12,
				10,
			],
		),
	).toBeUndefined();
	expect(
		issuesFn(
			[
				2,
				15,
			],
			[
				12,
				10,
			],
		),
	).toEqual([
		"phases.0.blend.durationMs",
	]);
	expect(
		issuesFn(
			[
				2,
				0,
			],
			[
				12,
				11,
			],
		),
	).toEqual([
		"phases.1.blend.durationMs",
	]);
	expect(
		issuesFn(
			[
				12,
				0,
			],
			[
				12,
				0,
			],
		),
	).toEqual([
		"phases.1.timeOfDayMs",
	]);
	expect(
		issuesFn(
			[
				12,
				0,
			],
			[
				2,
				0,
			],
		),
	).toEqual([
		"phases.1.timeOfDayMs",
	]);
	expect(
		issuesFn([
			12,
			23,
		]),
	).toBeUndefined();
});
