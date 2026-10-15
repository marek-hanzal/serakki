import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { listGamesFx } from "~/game-catalog/fx/listGamesFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

const createStorageFn = (
	files: ReadonlyArray<GameDirectoryFileSchema.Type>,
): GameDirectoryStorage => ({
	listFx: Effect.succeed(files),
	readFx: () => Effect.die("Unexpected exact read."),
	removeFx: () => Effect.void,
});

describe("listGamesFx", () => {
	it("projects installed metadata without reading package bodies", async () => {
		const storage = createStorageFn([
			{
				packageId: "package:catalog",
				filename: "package%3Acatalog.directory",
				contentHash: "a".repeat(64),
				title: "Catalog",
				runtime: "game" as const,
				version: "1.0",
				serakki: SerakkiAppVersion,
				projectRevision: 1,
				source: "user",
				overridesBundled: true,
			},
		]);

		await expect(
			Effect.runPromise(
				listGamesFx().pipe(Effect.provideService(GameDirectoryStorage, storage)),
			),
		).resolves.toEqual([
			expect.objectContaining({
				packageId: "package:catalog",
				runtime: "game",
				source: "user",
				overridesBundled: true,
			}),
		]);
	});

	it("falls back to bundled metadata when the user record is invalid", async () => {
		const storage = createStorageFn([
			{
				packageId: "package:fallback",
				filename: "package%3Afallback.directory",
				contentHash: "a".repeat(64),
				title: "Bundled",
				runtime: "mini" as const,
				version: "1.0",
				serakki: SerakkiAppVersion,
				projectRevision: 1,
				source: "bundled",
				overridesBundled: false,
			},
			{
				packageId: "package:fallback",
				filename: "package%3Afallback.directory",
				contentHash: "b".repeat(64),
				title: "Invalid",
				runtime: "mini" as const,
				version: "invalid",
				serakki: SerakkiAppVersion,
				projectRevision: 1,
				source: "user",
				overridesBundled: true,
			},
		]);

		await expect(
			Effect.runPromise(
				listGamesFx().pipe(Effect.provideService(GameDirectoryStorage, storage)),
			),
		).resolves.toEqual([
			expect.objectContaining({
				packageId: "package:fallback",
				source: "bundled",
			}),
		]);
	});
});
