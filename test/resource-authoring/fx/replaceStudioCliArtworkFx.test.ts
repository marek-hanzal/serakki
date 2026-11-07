import * as NodeServices from "@effect/platform-node/NodeServices";
import { access, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { Effect, FileSystem } from "effect";
import { expect, it } from "vitest";
import { readMaterialBakeResourceUidFn } from "~/artwork-material/fn/readMaterialBakeResourceUidFn";
import { replaceStudioCliArtworkFx } from "~/resource-authoring/fx/replaceStudioCliArtworkFx";
import { createAlternateTestAvifBytes } from "~test/game-directory-support/fn/createTestAvifBytes";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";

it("rejects CLI replacement after the open project changes during Material staging without publishing or changing files", async () => {
	const harness = await createProjectTestHarness("serakki-cli-replacement-admission-");
	try {
		let currentProjectId: string | undefined;
		let replacing = false;
		let switched = false;
		const stagedPaths: string[] = [];
		const maskUid = readMaterialBakeResourceUidFn("item-water", "mask");
		const native = Effect.runSync(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const repository = await harness.openRepository({
			...native,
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
							if (replacing && basename(target) === maskUid) {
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
			"artwork/item-water.avif",
			"artwork/item-water.pack.avif",
		];
		const maskPath = join(before.root, "material", `${maskUid}.avif`);
		await expect(access(maskPath)).rejects.toMatchObject({
			code: "ENOENT",
		});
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
						artworkId: "item-water",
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
		expect(stagedPaths).not.toEqual([]);
		await Effect.runPromise(repository.awaitIdleFx);
		expect(
			await Effect.runPromise(repository.readProjectSnapshotFx(project.projectId)),
		).toEqual(before);
		expect(await Promise.all(files.map((file) => readFile(join(before.root, file))))).toEqual(
			originalBytes,
		);
		await expect(access(maskPath)).rejects.toMatchObject({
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
