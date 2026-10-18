import { Effect } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createTestImage } from "~test/image-processing/testImage";
import { expect, it } from "vitest";
import { createProjectTestHarness } from "./support/createProjectTestHarness";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";

it("filesystem Editor shares persistent resize cache without reusing a stale Build projection", async () => {
	const harness = await createProjectTestHarness("serakki-editor-resize-cache-");
	try {
		const root = await harness.createExternalProject("editor-resize-cache");
		await writeFile(
			join(root, "artwork", "item-water.avif"),
			await createTestImage({
				width: 520,
				height: 520,
				format: "avif",
				color: [
					255,
					0,
					0,
					255,
				],
			}),
		);
		const repository = await harness.openRepository();
		const project = await Effect.runPromise(
			repository.openProjectFx({
				root,
			}),
		);
		const initial = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);
		const cacheDirectory = join(root, ".serakki-cache", "artwork-jsquash");
		const cacheEntries = await readdir(cacheDirectory);
		expect(cacheEntries.filter((entry) => entry.endsWith(".avif"))).toHaveLength(1);
		const cached = join(cacheDirectory, cacheEntries[0]!);
		const cacheBytes = await readFile(cached);
		const cachedAt = (await stat(cached)).mtime;
		await rm(join(root, "build"), {
			recursive: true,
		});
		const commit = await Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: serializeGameConfigFn({
					...project.config,
					meta: {
						...project.config.meta,
						title: "Fresh Editor config",
					},
				}),
			}),
		);
		const current = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);
		expect(await readdir(cacheDirectory)).toEqual(cacheEntries);
		expect(await readFile(cached)).toEqual(cacheBytes);
		expect((await stat(cached)).mtime).toEqual(cachedAt);
		expect(current.revision).toBe(commit.revision);
		expect(current.contentHash).not.toBe(initial.contentHash);
		const directory = await Effect.runPromise(
			readGameDirectoryFx({
				input: join(root, "build"),
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		expect(directory.projectRevision).toBe(commit.revision);
		expect(directory.config.meta.title).toBe("Fresh Editor config");
	} finally {
		await harness.close();
	}
});
