import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { importSerapackFileFx } from "~/serapack-catalog/fx/importSerapackFileFx";
import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";

describe("importSerapackFileFx", () => {
	it("imports the exact selected source through native storage", async () => {
		const imported: SerapackStorage.FilesystemFile = {
			packageId: "package:test",
			filename: "package%3Atest.serapack",
			contentHash: "a".repeat(64),
			title: "Test",
			runtime: "mini" as const,
			version: "1.0",
			serakki: "0.5.0",
			projectRevision: 1,
			provenance: {
				type: "community",
			},
			source: "user",
			overridesBundled: false,
		};
		const storage = {
			listFx: Effect.succeed([]),
			readFx: () => Effect.succeed([]),
			removeFx: () => Effect.void,
			importFx: (sourcePath: string) => {
				expect(sourcePath).toBe("/selected/game.serapack");
				return Effect.succeed(imported);
			},
			openUserDirectoryFx: Effect.void,
		} satisfies SerapackStorage;

		await expect(
			Effect.runPromise(
				importSerapackFileFx("/selected/game.serapack").pipe(
					Effect.provideService(SerapackStorage, storage),
				),
			),
		).resolves.toMatchObject({
			packageId: "package:test",
			contentHash: "a".repeat(64),
		});
	});
});
