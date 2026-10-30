import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { expect, it } from "vitest";
import { readNearestGridLocationFn } from "~/item-placement/fn/readNearestGridLocationFn";

const locationFn = (
	x: number,
	y: number,
	space = readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
) => ({
	scope: "board" as const,
	space,
	position: {
		x,
		y,
	},
});

it.each([
	{
		name: "Manhattan rather than gameplay distance",
		origin: {
			x: 0,
			y: 0,
		},
		cells: [
			[
				2,
				2,
			],
			[
				0,
				3,
			],
		],
	},
	{
		name: "row before column",
		origin: {
			x: 1,
			y: 1,
		},
		cells: [
			[
				0,
				1,
			],
			[
				1,
				0,
			],
		],
	},
	{
		name: "column after equal rows",
		origin: {
			x: 1,
			y: 1,
		},
		cells: [
			[
				2,
				1,
			],
			[
				0,
				1,
			],
		],
	},
] as const)("selects by $name", ({ origin, cells }) => {
	const locations = cells.map(([x, y]) => locationFn(x, y));
	expect(
		readNearestGridLocationFn({
			locations,
			origin,
		}),
	).toBe(locations[1]);
});

it("retains the first exact tie and the original input references and order", () => {
	const first = locationFn(
		2,
		1,
		readSpaceInstanceIdFn({
			spaceUid: "room-4",
		}),
	);
	const locations = Object.freeze([
		locationFn(3, 1),
		first,
		locationFn(
			2,
			1,
			readSpaceInstanceIdFn({
				spaceUid: "room-7",
			}),
		),
	]);
	expect(
		readNearestGridLocationFn({
			locations,
			origin: {
				x: 2,
				y: 1,
			},
		}),
	).toBe(first);
	expect(locations).toEqual([
		locationFn(3, 1),
		first,
		locationFn(
			2,
			1,
			readSpaceInstanceIdFn({
				spaceUid: "room-7",
			}),
		),
	]);
});
