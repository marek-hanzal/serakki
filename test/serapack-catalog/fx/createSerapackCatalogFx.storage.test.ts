import { Effect, SubscriptionRef } from "effect";
import { expect, it } from "vitest";
import { createSerapackCatalogFx } from "~/serapack-catalog/fx/createSerapackCatalogFx";
import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import { UnusedSerapackStorage } from "~test/support/UnusedSerapackStorage";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

it("pins one storage for default catalog mutations and their recovery reads despite caller replacement", async () => {
	const file: SerapackStorage.FilesystemFile = {
		packageId: "catalog:selected",
		filename: "selected.serapack",
		contentHash: "a".repeat(64),
		title: "Selected",
		runtime: "mini" as const,
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		provenance: {
			type: "community",
		},
		source: "user",
		overridesBundled: false,
	};
	const calls: string[] = [];
	let files: readonly SerapackStorage.Candidate[] = [];
	const failure = new Error("remove refused");
	const storage: SerapackStorage = {
		...UnusedSerapackStorage,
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
		installEditorBuildFx: (record) =>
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
		createSerapackCatalogFx().pipe(Effect.provideService(SerapackStorage, storage)),
	);
	const run = <A, E>(effect: Effect.Effect<A, E>) =>
		Effect.runPromise(
			effect.pipe(Effect.provideService(SerapackStorage, UnusedSerapackStorage)),
		);
	await run(catalog.refreshFx);
	await run(catalog.importFileFx("/selected/game.serapack"));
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
		serapacks: [
			{
				packageId: file.packageId,
			},
		],
	});
});
