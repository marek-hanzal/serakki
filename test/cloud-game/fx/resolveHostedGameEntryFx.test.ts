import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { resolveHostedGameEntryFx } from "~/cloud-game/fx/resolveHostedGameEntryFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";

it("admits explicit Game entry through its exact package read without full discovery, and retains saved-game confirmation for that identity", async () => {
	const id = "Premium / exact";
	const readFx = vi.fn((packageId: string) =>
		Effect.succeed(
			packageId === id
				? ([
						{
							packageId: id,
							title: "Current title",
							titleTranslations: {
								cs: "Současný název",
							},
							filename: "pack.json",
							source: "bundled",
							overridesBundled: false,
							contentHash: "a".repeat(64),
							version: "1.0",
							serakki: SerakkiAppVersion,
							projectRevision: 1,
							config: {},
							resources: [],
						},
					] satisfies GameDirectoryStorage.InstalledFile[])
				: [],
		),
	);
	const listSavesFx = vi.fn((key: GameSaveStorage.Key) =>
		Effect.succeed([
			{
				slot: "current",
				savedAt: key.packageId === id ? 1 : null,
			},
		] satisfies GameSaveStorage.Slot[]),
	);
	const games: GameDirectoryStorage = {
		listFx: Effect.die("Unrelated discovery is unavailable."),
		readFx,
		removeFx: () => Effect.void,
	};
	const saves: GameSaveStorage = {
		listFx: listSavesFx,
		readFx: () => Effect.succeed(null),
		clearFx: () => Effect.void,
		writeFx: () => Effect.void,
		restoreFx: () => Effect.void,
	};
	const runEntryFn = (packageId: string) =>
		Effect.runPromise(
			resolveHostedGameEntryFx({
				packageId,
			}).pipe(
				Effect.provideService(GameDirectoryStorage, games),
				Effect.provideService(GameSaveStorage, saves),
			),
		);
	expect(await runEntryFn(id)).toMatchObject({
		packageId: id,
		confirmNewGame: true,
		title: "Current title",
		titleTranslations: {
			cs: "Současný název",
		},
	});
	expect(readFx).toHaveBeenCalledExactlyOnceWith(id);
	expect(listSavesFx).toHaveBeenCalledExactlyOnceWith({
		packageId: id,
	});
	await expect(runEntryFn("missing")).rejects.toThrow("unavailable");
	expect(listSavesFx).toHaveBeenCalledTimes(1);
});
