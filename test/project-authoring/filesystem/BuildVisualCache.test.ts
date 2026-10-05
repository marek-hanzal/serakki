import { Effect, Logger } from "effect";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { expect, it } from "vitest";
import { createProjectTestHarness } from "./support/createProjectTestHarness";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";
import {
	decodeTestSerapackEnvelopeFx,
	decodeTestSerapackPayloadFx,
} from "~test/serapack-support/fx/testSerapackCodecFx";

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
		const messages: unknown[] = [];
		const logger = Logger.layer([
			Logger.make(({ message }) => messages.push(message)),
		]);
		const initial = await Effect.runPromise(
			repository
				.buildProjectFx({
					projectId: project.projectId,
				})
				.pipe(Effect.provide(logger)),
		);
		expect(messages.flat()).toContain("Packed Artwork resize cache: 0 hits, 1 conversions.");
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
			repository
				.buildProjectFx({
					projectId: project.projectId,
				})
				.pipe(Effect.provide(logger)),
		);
		expect(messages.flat()).toContain("Packed Artwork resize cache: 1 hits, 0 conversions.");
		expect(current.revision).toBe(commit.revision);
		expect(current.contentHash).not.toBe(initial.contentHash);
		const artifact = join(root, "build", "editor-resize-cache.serapack");
		const layout = await Effect.runPromise(readSerapackFileLayoutFx(artifact));
		expect(layout.manifest.projectRevision).toBe(commit.revision);
		const envelope = Effect.runSync(decodeTestSerapackEnvelopeFx(await readFile(artifact)));
		const payload = Effect.runSync(decodeTestSerapackPayloadFx(envelope.payload));
		expect(payload.config.meta.title).toBe("Fresh Editor config");
	} finally {
		await harness.close();
	}
});
