import * as NodeServices from "@effect/platform-node/NodeServices";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import { expect, it, vi } from "vitest";

import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import { importEditorSelectedResourceFilesFx } from "~/resource-authoring/fx/importEditorSelectedResourceFilesFx";

it.each([
	"music",
	"sfx",
] as const)("imports canonical %s unchanged without FFmpeg", async (type) => {
	const harness = await createProjectTestHarness("serakki-canonical-audio-import-");
	try {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const source = join(harness.temporaryDirectory, "canonical.ogg");
		const bytes = createTestOggOpusBytesFn();
		await writeFile(source, bytes);
		const native = await Effect.runPromise(
			ChildProcessSpawner.ChildProcessSpawner.pipe(Effect.provide(NodeServices.layer)),
		);
		const spawnFn = vi.fn((command: ChildProcess.Command) => {
			if (command._tag !== "StandardCommand") throw new Error("Unexpected audio pipeline.");
			return native.spawn(
				ChildProcess.make(
					join(harness.temporaryDirectory, "missing-ffmpeg"),
					command.args,
					command.options,
				),
			);
		});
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
			}).pipe(
				Effect.provideService(
					ChildProcessSpawner.ChildProcessSpawner,
					ChildProcessSpawner.make(spawnFn),
				),
			),
		);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		const resource = imported.resources[0];
		if (root === null || resource === undefined) throw new Error("Missing imported audio.");
		expect(spawnFn).not.toHaveBeenCalled();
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
