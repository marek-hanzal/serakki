import { Effect } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { expect, it, vi } from "vitest";
import { createProjectTestHarness } from "./support/createProjectTestHarness";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";

it("filesystem Editor shares persistent resize cache without reusing a stale Build projection", async () => {
	const harness = await createProjectTestHarness("serakki-editor-resize-cache-");
	try {
		const root = await harness.createExternalProject("editor-resize-cache");
		await writeFile(
			join(root, "artwork", "item-water.avif"),
			await sharp({
				create: {
					width: 520,
					height: 520,
					channels: 4,
					background: "red",
				},
			})
				.avif({
					lossless: true,
					effort: 0,
				})
				.toBuffer(),
		);
		const repository = await harness.openRepository();
		const project = await Effect.runPromise(
			repository.openProjectFx({
				root,
			}),
		);
		const encodeFn = vi.spyOn(sharp.prototype, "toBuffer");
		const initial = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);
		expect(encodeFn).toHaveBeenCalledTimes(1);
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
		expect(encodeFn).toHaveBeenCalledTimes(1);
		encodeFn.mockRestore();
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
