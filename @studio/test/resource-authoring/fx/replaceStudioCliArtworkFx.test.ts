import { StudioTestUids } from "~test/project-authoring/support/studioTestPayload";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { access, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { Effect, FileSystem } from "effect";
import { expect, it } from "vitest";
import { replaceStudioCliArtworkFx } from "~studio/resource-authoring/fx/replaceStudioCliArtworkFx";
import { createAlternateTestAvifBytes } from "~test/game-directory-support/fn/createTestAvifBytes";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";

it("rejects CLI replacement after the open project changes during Material staging without publishing or changing files", async () => {
	const harness = await createProjectTestHarness("serakki-cli-replacement-admission-");
	try {
		let currentProjectId: string | undefined;
		let replacing = false;
		let switched = false;
		const stagedPaths: string[] = [];
		const materialWrites: string[] = [];
		const materialDirectories = new Set<string>();
		let stagingRoot: string | undefined;
		const native = Effect.runSync(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const repository = await harness.openRepository({
			...native,
			makeTempDirectory: (options) =>
				native.makeTempDirectory(options).pipe(
					Effect.tap((directory) =>
						Effect.sync(() => {
							// The repository owns one root; generated Material bodies use direct child directories.
							if (options === undefined && stagingRoot === undefined)
								stagingRoot = directory;
							if (replacing && options?.directory === stagingRoot)
								materialDirectories.add(directory);
						}),
					),
				),
			copyFile: (source, target) =>
				native.copyFile(source, target).pipe(
					Effect.tap(() =>
						Effect.sync(() => {
							if (replacing) stagedPaths.push(target);
						}),
					),
				),
			writeFile: (target, bytes, options) =>
				native.writeFile(target, bytes, options).pipe(
					Effect.tap(() =>
						Effect.sync(() => {
							if (
								replacing &&
								materialDirectories.has(dirname(target)) &&
								/^[1-9][0-9]*$/.test(basename(target))
							) {
								materialWrites.push(target);
								stagedPaths.push(target);
								currentProjectId = "another-project";
								switched = true;
							}
						}),
					),
				),
		});
		const project = await harness.createProject(repository);
		currentProjectId = project.projectId;
		await Effect.runPromise(repository.awaitIdleFx);
		const before = await Effect.runPromise(repository.readProjectSnapshotFx(project.projectId));
		if (before?.status !== "changed") throw new Error("Missing initial project publication.");
		const files = [
			"project.json",
			`artwork/${StudioTestUids.waterArtwork}.avif`,
			`artwork/${StudioTestUids.waterArtwork}.pack.avif`,
		];
		const materialDirectory = join(before.root, "material");
		const materialFilesFn = async () => {
			try {
				return await readdir(materialDirectory);
			} catch (cause) {
				if (cause instanceof Error && "code" in cause && cause.code === "ENOENT") return [];
				throw cause;
			}
		};
		await expect(materialFilesFn()).resolves.toEqual([]);

		const originalBytes = await Promise.all(
			files.map((file) => readFile(join(before.root, file))),
		);
		const source = join(harness.temporaryDirectory, "replacement.avif");
		await writeFile(source, createAlternateTestAvifBytes());
		replacing = true;
		await expect(
			Effect.runPromise(
				replaceStudioCliArtworkFx({
					input: {
						operation: "replace-artwork",
						projectId: project.projectId,
						artworkId: StudioTestUids.waterArtwork,
						token: before.authoringToken,
						path: source,
					},
					repository,
					readProjectIdFn: () => currentProjectId,
				}),
			),
		).rejects.toMatchObject({
			reason: "snapshot-conflict",
		});
		expect(switched).toBe(true);
		expect(materialDirectories.size).toBeGreaterThan(0);
		expect(
			materialWrites.every(
				(target) =>
					materialDirectories.has(dirname(target)) &&
					dirname(dirname(target)) === stagingRoot,
			),
		).toBe(true);
		expect(stagedPaths).not.toEqual([]);
		await Effect.runPromise(repository.awaitIdleFx);
		expect(
			await Effect.runPromise(repository.readProjectSnapshotFx(project.projectId)),
		).toEqual(before);
		expect(await Promise.all(files.map((file) => readFile(join(before.root, file))))).toEqual(
			originalBytes,
		);
		await expect(materialFilesFn()).resolves.toEqual([]);
		expect(materialWrites.length).toBeGreaterThan(0);
		for (const path of materialWrites)
			await expect(access(path)).rejects.toMatchObject({
				code: "ENOENT",
			});

		for (const target of stagedPaths)
			await expect(access(dirname(target))).rejects.toMatchObject({
				code: "ENOENT",
			});
	} finally {
		await harness.close();
	}
});
