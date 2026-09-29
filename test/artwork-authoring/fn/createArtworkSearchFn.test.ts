import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";

import { createArtworkSearchFn } from "~/artwork-authoring/fn/createArtworkSearchFn";
import {
	editorTestResources,
	editorTestConfig,
} from "~test/project-authoring/support/editorTestPayload";

describe("createArtworkSearchFn", () => {
	it("applies the canonical usage filter before fuzzy search", () => {
		const resources = [
			...editorTestResources,
			{
				size: 0,
				version: "1",
				uid: "forge-image",
				title: "forge-image",
				type: "artwork" as const,
			},
		];

		const searchFn = createArtworkSearchFn({
			config: prepareGameConfigFn(editorTestConfig),
			filter: "unused",
			resources,
		});
		expect(searchFn("frge").map(({ uid }) => uid)).toEqual([
			"forge-image",
		]);
		expect(searchFn("hero")).toEqual([]);
		expect(searchFn("forge-image").map(({ uid }) => uid)).toEqual([
			"forge-image",
		]);
	});
});
