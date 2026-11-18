import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { readDefaultPackageIdFx } from "~/game-catalog/fx/readDefaultPackageIdFx";

describe("default bundled identity admission", () => {
	it("rejects ambiguous bundled defaults instead of picking a different game by scan order", async () => {
		await expect(
			Effect.runPromise(
				readDefaultPackageIdFx({
					candidates: [
						{
							packageId: "one",
							isDefault: true,
							source: "bundled",
						},
						{
							packageId: "two",
							isDefault: true,
							source: "bundled",
						},
					],
				}),
			),
		).rejects.toThrow("Expected one bundled default game");
	});
});
