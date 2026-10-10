import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import * as fuzzySearch from "~/fuzzy-search/fn/createFuzzySearchFn";
import { createEditorProjectSearchFx } from "~/project-search/fx/createEditorProjectSearchFx";
import { projectFn } from "~test/artwork-authoring/ui/useEditorArtworkLibrary.test/fixtures";

describe("Editor Project search indexes", () => {
	it("acquires one index per used catalog vocabulary, never for empty queries or later queries", () => {
		const build = vi.spyOn(fuzzySearch, "createFuzzySearchFn");
		const search = Effect.runSync(createEditorProjectSearchFx(projectFn()));
		search.searchItemsFn("");
		search.searchArtworkFn(" ");
		search.searchImagesFn("");
		search.searchResourcesFn("artwork", "");
		expect(build).not.toHaveBeenCalled();

		search.searchItemsFn("Water");
		search.searchItemsFn("water");
		expect(build).toHaveBeenCalledTimes(1);
		expect(search.searchArtworkFn("AVIF")).toHaveLength(3);
		expect(search.searchArtworkFn("art-spare")[0]?.uid).toBe("art-spare");
		expect(build).toHaveBeenCalledTimes(2);
		// Format/type gallery vocabulary must not leak into reference pickers.
		expect(search.searchResourcesFn("artwork", "AVIF")).toEqual([]);
		search.searchResourcesFn("artwork", "art-spare");
		expect(build).toHaveBeenCalledTimes(3);
		expect(search.searchImagesFn("AVIF")).toHaveLength(1);
		expect(search.searchResourcesFn("image", "AVIF")).toEqual([]);
		expect(build).toHaveBeenCalledTimes(5);
	});
});
