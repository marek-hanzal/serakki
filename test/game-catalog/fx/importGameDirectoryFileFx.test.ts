import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { importGameDirectoryFileFx } from "~/game-catalog/fx/importGameDirectoryFileFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";

describe("importGameDirectoryFileFx", () => {
	it("imports the exact selected source through native storage", async () => {
		const imported: GameDirectoryFileSchema.Type = {
			packageId: "package:test",
			filename: "package%3Atest.directory",
			contentHash: "a".repeat(64),
			title: "Test",
			runtime: "mini" as const,
			version: "1.0",
			serakki: "0.5.0",
			projectRevision: 1,
			source: "user",
			overridesBundled: false,
		};
		const storage = {
			listFx: Effect.succeed([]),
			readFx: () => Effect.succeed([]),
			removeFx: () => Effect.void,
			importFx: (sourcePath: string) => {
				expect(sourcePath).toBe("/selected/game");
				return Effect.succeed(imported);
			},
		} satisfies GameDirectoryStorage;

		await expect(
			Effect.runPromise(
				importGameDirectoryFileFx("/selected/game").pipe(
					Effect.provideService(GameDirectoryStorage, storage),
				),
			),
		).resolves.toMatchObject({
			packageId: "package:test",
			contentHash: "a".repeat(64),
		});
	});
});
