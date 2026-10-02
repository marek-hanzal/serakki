import { Effect, FileSystem } from "effect";
import { mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { importUserSerapackFx } from "~electron/main/serapack/importUserSerapackFx";
import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";
import {
	createTestSerapack,
	testSerapackConfig,
} from "~test/serapack-support/fx/createTestSerapack";
import { createNodeFileSystem } from "./createFilesystemSerapackCatalogFx.test/fixture";

let root = "";
beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-import-")));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("importUserSerapackFx", () => {
	it("persists opaque media without creating extracted files and cleans staging before settlement", async () => {
		const sourcePath = join(root, "source.serapack");
		const bytes = createTestSerapack();
		await writeFile(sourcePath, bytes);
		const layout = await Effect.runPromise(readSerapackFileLayoutFx(sourcePath));
		for (const resource of layout.resources)
			bytes.fill(255, resource.offset, resource.offset + resource.length);
		await writeFile(sourcePath, bytes);
		const stagingRoot = join(root, "installed");
		const userRoot = join(root, "user");
		const native = await createNodeFileSystem();
		let stagedEntries: string[] = [];
		const fileSystem = {
			...native,
			copyFile: (source, target) =>
				native.copyFile(source, target).pipe(
					Effect.tap(() =>
						dirname(target) === userRoot
							? Effect.promise(async () => {
									stagedEntries = await readdir(dirname(source));
								})
							: Effect.void,
					),
				),
		} satisfies FileSystem.FileSystem;
		const imported = await Effect.runPromise(
			importUserSerapackFx({
				sourcePath,
				stagingRoot,
				userRoot,
				fileSystem,
				runtime: "game",
			}),
		);
		expect(stagedEntries).toEqual([
			"source.serapack",
		]);
		expect(new Uint8Array(await readFile(join(userRoot, imported.filename)))).toEqual(bytes);
		expect(imported.provenance.type).toBe("community");
		expect(await readdir(stagingRoot)).toEqual([]);
	});

	it("rejects broken Resource references before replacing an existing package and cleans staging", async () => {
		const fileSystem = await createNodeFileSystem();
		const sourcePath = join(root, "source.serapack");
		const stagingRoot = join(root, "installed");
		const userRoot = join(root, "user");
		const props = {
			sourcePath,
			stagingRoot,
			userRoot,
			fileSystem,
			runtime: "game" as const,
		};
		const original = createTestSerapack();
		await writeFile(sourcePath, original);
		const imported = await Effect.runPromise(importUserSerapackFx(props));
		await writeFile(
			sourcePath,
			createTestSerapack({
				...testSerapackConfig,
				resources: {
					hero: "missing",
				},
			}),
		);
		expect(await Effect.runPromise(Effect.result(importUserSerapackFx(props)))).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "GameValidationError",
			},
		});
		expect(new Uint8Array(await readFile(join(userRoot, imported.filename)))).toEqual(original);
		expect(await readdir(stagingRoot)).toEqual([]);
	});
});
