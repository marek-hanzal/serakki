import { describe, expect, it } from "vitest";

import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";

const candidate = (value: string, ...terms: string[]) => ({
	terms,
	value,
});

describe("createFuzzySearchFn", () => {
	it("keeps exact matches first without hiding broader fuzzy matches", () => {
		const fuzzyFn = createFuzzySearchFn({
			candidates: [
				candidate("exact:first", "Bakery I Blueprint"),
				candidate("fuzzy", "Blueprint: Bakery I"),
				candidate("exact:second", " bakery i blueprint "),
			],
		});

		expect(fuzzyFn("BAKERY I BLUEPRINT")).toEqual([
			"exact:first",
			"exact:second",
			"fuzzy",
		]);
	});
});
