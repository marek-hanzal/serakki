import { describe, expect, it } from "vitest";

import { readProjectFormDestinationForPathFn } from "~/project-authoring/fn/readProjectFormDestinationForPathFn";

const values = {
	start: {
		currentSpace: 0,
		spaces: [],
	},
	templates: [],
};

describe("readProjectFormDestinationForPathFn", () => {
	it("routes an invalid named avatar to its fixed Images box", () => {
		expect(
			readProjectFormDestinationForPathFn(
				[
					"avatars",
					"avatar-04",
				],
				values,
			),
		).toEqual({
			avatar: 3,
			sectionId: "images",
		});
		expect(
			readProjectFormDestinationForPathFn(
				[
					"hero",
				],
				values,
			),
		).toEqual({
			sectionId: "images",
		});
	});
});
