import { expect, it } from "vitest";
import { allocateMaterialSourcesFn } from "~/production-input/fn/allocateMaterialSourcesFn";

it("bounds candidate reads for a large conflict-free material batch", () => {
	const quantity = 1000;
	const candidates = Array.from(
		{
			length: quantity,
		},
		(_, index) => `material:${index}`,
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
	expect(result).toEqual(
		candidates.map((sourceItemId) => ({
			inputIndex: 0,
			sourceItemId,
		})),
	);
	// Count selection and result projection together, without a wall-clock threshold.
	expect(reads).toBeLessThanOrEqual(3 * quantity);
});

it("reroutes through occupied slots while preserving multi-item candidate order", () => {
	const inputs = [
		[
			"a",
			"b",
			"c",
		],
		[
			"a",
			"d",
			"e",
		],
		[
			"d",
			"e",
			"f",
		],
		[
			"d",
			"e",
			"f",
		],
	].map((itemIds, inputIndex) =>
		Object.freeze({
			inputIndex,
			itemIds: Object.freeze(itemIds),
			quantity: inputIndex < 2 ? 2 : 1,
		}),
	);
	// The last slot takes d; its old owner takes a, whose old owner takes the free c.
	expect(allocateMaterialSourcesFn(Object.freeze(inputs))).toEqual([
		{
			inputIndex: 0,
			sourceItemId: "b",
		},
		{
			inputIndex: 0,
			sourceItemId: "c",
		},
		{
			inputIndex: 1,
			sourceItemId: "a",
		},
		{
			inputIndex: 1,
			sourceItemId: "e",
		},
		{
			inputIndex: 2,
			sourceItemId: "f",
		},
		{
			inputIndex: 3,
			sourceItemId: "d",
		},
	]);
});
