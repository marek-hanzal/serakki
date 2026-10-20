import { expect, it, vi } from "vitest";
import { editEditorCollectionFn } from "~/editor-control/fn/editEditorCollectionFn";

it("duplicates only the selected occurrence using its owner copy policy", () => {
	const original = {
		uid: "original",
	};
	const duplicate = {
		uid: "duplicate",
	};
	const neighbor = {
		uid: "neighbor",
	};
	const values = [
		original,
		original,
		neighbor,
	];
	const copyFn = vi.fn(() => duplicate);
	const result = editEditorCollectionFn(values, {
		type: "duplicate",
		index: 1,
		copyFn,
	});

	expect(copyFn).toHaveBeenCalledExactlyOnceWith(original);
	expect(result).toHaveLength(4);
	expect(result[0]).toBe(original);
	expect(result[1]).toBe(original);
	expect(result[2]).toBe(duplicate);
	expect(result[3]).toBe(neighbor);
	expect(values).toEqual([
		original,
		original,
		neighbor,
	]);
});
