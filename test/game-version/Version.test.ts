import { describe, expect, it } from "vitest";

import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { VersionSchema } from "~/game-version/schema/VersionSchema";

describe("game version", () => {
	it("round-trips canonical structured parts through external provenance", () => {
		const parts = VersionPartsSchema.parse({
			major: Number.MAX_SAFE_INTEGER,
			minor: 42,
			suffix: "preview.1-a",
		});
		const version = formatVersionFn(parts);

		expect(version).toBe("9007199254740991.42-preview.1-a");
		expect(parseVersionFn(VersionSchema.parse(version))).toEqual(parts);
	});
});
