import { Effect } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createProjectTestHarness } from "./support/createProjectTestHarness";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";

it("filesystem Studio copies prepared visuals without reusing a stale Build projection", async () => {
	const harness = await createProjectTestHarness("serakki-studio-prepared-visual-");
	try {
		const root = await harness.createExternalProject("studio-prepared-visual");
		const prepared = join(root, "artwork", "item-water.pack.avif");
		const preparedBytes = Buffer.from("prepared artwork");
		await writeFile(prepared, preparedBytes);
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
		expect(await readFile(join(root, "build", "item-water.avif"))).toEqual(preparedBytes);
		const preparedAt = (await stat(prepared)).mtime;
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
						title: "Fresh Studio config",
					},
				}),
			}),
		);
		const current = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);
		expect(await readFile(prepared)).toEqual(preparedBytes);
		expect((await stat(prepared)).mtime).toEqual(preparedAt);
		expect(await readFile(join(root, "build", "item-water.avif"))).toEqual(preparedBytes);
		expect(current.revision).toBe(commit.revision);
		expect(current.contentHash).not.toBe(initial.contentHash);
		const directory = await Effect.runPromise(
			readGameDirectoryFx({
				input: join(root, "build"),
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		expect(directory.projectRevision).toBe(commit.revision);
		expect(directory.config.meta.title).toBe("Fresh Studio config");
	} finally {
		await harness.close();
	}
});
