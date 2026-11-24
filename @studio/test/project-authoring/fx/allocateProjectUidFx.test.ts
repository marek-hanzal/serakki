import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { allocateProjectUidFx } from "~studio/project-authoring/fx/allocateProjectUidFx";

afterEach(() => {
	vi.restoreAllMocks();
});

it("redraws zero and occupied project UIDs until it finds a free positive identity", () => {
	const draws = [
		0,
		101,
		202,
		4242,
	];
	vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
		const word = draws.shift();
		if (!(array instanceof Uint32Array) || word === undefined)
			throw new Error("Unexpected UID entropy request");
		array[0] = word;
		return array;
	});
	expect(
		Effect.runSync(
			allocateProjectUidFx(
				new Set([
					101,
					202,
				]),
			),
		),
	).toBe(4242);
	expect(draws).toEqual([]);
});
