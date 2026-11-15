import { expect, it } from "vitest";
import { allocateMaterialSourcesFn } from "~/production-input/fn/allocateMaterialSourcesFn";

it("bounds candidate reads for a large conflict-free material batch", () => {
	const quantity = 1000;
	const candidates = Array.from(
		{
			length: quantity,
		},
		(_, index) => index + 1,
	);
	let reads = 0;
	const itemIds = new Proxy(Object.freeze(candidates), {
		get(target, key, receiver) {
			if (typeof key === "string" && /^\d+$/.test(key)) reads++;
			return Reflect.get(target, key, receiver);
		},
	});
	const result = allocateMaterialSourcesFn([
		{
			inputIndex: 0,
			itemIds,
			quantity,
		},
	]);
	expect(result.get(0)).toEqual(candidates);
	// Count selection and result projection together, without a wall-clock threshold.
	expect(reads).toBeLessThanOrEqual(3 * quantity);
});

it("reroutes through occupied slots while preserving multi-item candidate order", () => {
	const inputs = [
		[
			1,
			2,
			3,
		],
		[
			1,
			4,
			5,
		],
		[
			4,
			5,
			6,
		],
		[
			4,
			5,
			6,
		],
	].map((itemIds, inputIndex) =>
		Object.freeze({
			inputIndex,
			itemIds: Object.freeze(itemIds),
			quantity: inputIndex < 2 ? 2 : 1,
		}),
	);
	// The last slot takes4; its old owner takes1, whose old owner takes the free3.
	expect(allocateMaterialSourcesFn(Object.freeze(inputs))).toEqual(
		new Map([
			[
				0,
				[
					2,
					3,
				],
			],
			[
				1,
				[
					1,
					5,
				],
			],
			[
				2,
				[
					6,
				],
			],
			[
				3,
				[
					4,
				],
			],
		]),
	);
});
