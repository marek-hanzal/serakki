import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";
import { Effect, SubscriptionRef } from "effect";
import { expect, it } from "vitest";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

it("pins one storage for default catalog mutations and their recovery reads despite caller replacement", async () => {
	const file: GameDirectoryFileSchema.Type = {
		packageId: "catalog:selected",
		filename: "selected.directory",
		contentHash: "a".repeat(64),
		title: "Selected",
		runtime: "mini" as const,
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		source: "user",
		overridesBundled: false,
	};
	const calls: string[] = [];
	let files: readonly GameDirectoryFileSchema.Type[] = [];
	const failure = new Error("remove refused");
	const storage: GameDirectoryStorage = {
		...UnusedGameDirectoryStorage,
		listFx: Effect.sync(() => {
			calls.push("list");
			return files;
		}),
		importFx: () =>
			Effect.sync(() => {
				calls.push("import");
				files = [
					file,
				];
				return file;
			}),
		installStudioBuildFx: (record) =>
			Effect.sync(() => {
				calls.push(`install:${record.expectedRevision}`);
				return file;
			}),
		removeFx: () =>
			Effect.sync(() => {
				calls.push("remove");
			}).pipe(Effect.andThen(Effect.fail(failure))),
	};
	const catalog = await Effect.runPromise(
		createGameDirectoryCatalogFx().pipe(Effect.provideService(GameDirectoryStorage, storage)),
	);
	const run = <A, E>(effect: Effect.Effect<A, E>) =>
		Effect.runPromise(
			effect.pipe(Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage)),
		);
	await run(catalog.refreshFx);
	await run(catalog.importFileFx("/selected/game"));
	await run(
		catalog.installFx({
			packageId: file.packageId,
			expectedRevision: 2,
			contentHash: file.contentHash,
			expectedCurrent: {
				packageId: file.packageId,
				contentHash: file.contentHash,
				version: "1.0",
			},
		}),
	);
	await expect(run(catalog.removeFx(file.packageId))).rejects.toBe(failure);
	expect(calls).toEqual([
		"list",
		"import",
		"list",
		"install:2",
		"list",
		"remove",
		"list",
	]);
	expect(await Effect.runPromise(SubscriptionRef.get(catalog.state))).toMatchObject({
		type: "ready",
		games: [
			{
				packageId: file.packageId,
			},
		],
	});
});
