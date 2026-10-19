import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import { importEditorSelectedResourceFilesFx } from "~/resource-authoring/fx/importEditorSelectedResourceFilesFx";

it.each([
	"music",
	"sfx",
] as const)("imports canonical %s unchanged without a process capability", async (type) => {
	const harness = await createProjectTestHarness("serakki-canonical-audio-import-");
	try {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const source = join(harness.temporaryDirectory, "canonical.ogg");
		const bytes = createTestOggOpusBytesFn();
		await writeFile(source, bytes);
		const imported = await Effect.runPromise(
			importEditorSelectedResourceFilesFx({
				projectId: project.projectId,
				repository,
				type,
				files: [
					{
						name: "canonical.ogg",
						path: source,
					},
				],
			}),
		);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		const resource = imported.resources[0];
		if (root === null || resource === undefined) throw new Error("Missing imported audio.");
		expect(imported.resources).toHaveLength(1);
		expect(resource).toMatchObject({
			path: source,
			size: bytes.byteLength,
			type,
		});
		await Effect.runPromise(repository.awaitIdleFx);
		expect(await readFile(join(root, type, `${resource.uid}.ogg`))).toEqual(bytes);
		expect(await readFile(source)).toEqual(bytes);
		const published = await Effect.runPromise(repository.readProjectFx(project.projectId));
		expect(published?.resources).toContainEqual(
			expect.objectContaining({
				uid: resource.uid,
				size: bytes.byteLength,
				type,
			}),
		);
	} finally {
		await harness.close();
	}
});

it("rejects an unconverted audio batch before publishing any resource", async () => {
	const harness = await createProjectTestHarness("serakki-unconverted-audio-import-");
	try {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const canonical = join(harness.temporaryDirectory, "canonical.ogg");
		const unsupported = join(harness.temporaryDirectory, "unsupported.mp3");
		await writeFile(canonical, createTestOggOpusBytesFn());
		await writeFile(unsupported, "ID3 incomplete input");
		await expect(
			Effect.runPromise(
				importEditorSelectedResourceFilesFx({
					projectId: project.projectId,
					repository,
					type: "music",
					files: [
						{
							name: "canonical.ogg",
							path: canonical,
						},
						{
							name: "unsupported.mp3",
							path: unsupported,
						},
					],
				}),
			),
		).rejects.toMatchObject({
			operation: "upsert-resource",
			message: expect.stringContaining("in the Editor before upload"),
		});
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
	} finally {
		await harness.close();
	}
});
