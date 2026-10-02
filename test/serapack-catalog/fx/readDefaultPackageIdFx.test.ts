import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { readDefaultPackageIdFx } from "~/serapack-catalog/fx/readDefaultPackageIdFx";

describe("default bundled identity admission", () => {
	it("retains the archive-owned default through a user override without selecting unrelated content", async () => {
		expect(
			await Effect.runPromise(
				readDefaultPackageIdFx({
					candidates: [
						{
							packageId: "metadata-owned-game",
							isDefault: true,
							source: "user",
							overridesBundled: true,
						},
						{
							packageId: "unrelated-user-game",
							source: "user",
							overridesBundled: false,
						},
						{
							packageId: "metadata-owned-game",
							isDefault: true,
							source: "bundled",
							overridesBundled: false,
						},
					],
				}),
			),
		).toBe("metadata-owned-game");
	});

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
	it("keeps companion bundles and their overrides out of default selection", async () => {
		expect(
			await Effect.runPromise(
				readDefaultPackageIdFx({
					candidates: [
						{
							packageId: "companion",
							source: "bundled",
							isDefault: false,
						},
						{
							packageId: "companion",
							source: "user",
							overridesBundled: true,
							isDefault: false,
						},
					],
				}),
			),
		).toBeNull();
	});
});
