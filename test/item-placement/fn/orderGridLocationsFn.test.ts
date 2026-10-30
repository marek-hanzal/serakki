import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { describe, expect, it } from "vitest";

import { orderGridLocationsFn } from "~/item-placement/fn/orderGridLocationsFn";

const location = (x: number, y: number) => ({
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y,
	},
	scope: "board" as const,
});

describe("orderGridLocationsFn", () => {
	it("orders locations by Manhattan distance and scan-order ties", () => {
		const result = orderGridLocationsFn({
			locations: [
				location(3, 3),
				location(2, 1),
				location(0, 1),
				location(1, 4),
				location(1, 0),
			],
			origin: {
				x: 1,
				y: 1,
			},
		});
		expect(result).toEqual([
			location(1, 0),
			location(0, 1),
			location(2, 1),
			location(1, 4),
			location(3, 3),
		]);
	});
});
