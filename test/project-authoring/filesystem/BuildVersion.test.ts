import * as NodeServices from "@effect/platform-node/NodeServices";
import { access, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { Effect, FileSystem, PlatformError } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-build-version-");
});
afterEach(async () => harness.close());

describe("filesystem build version metadata", () => {
	it("persists output version and Notes in one snapshot without advancing authoring revision", async () => {
		const native = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const published: string[] = [];
		const repository = await harness.openRepository({
			...native,
			rename: (source, target) => {
				if (String(target).endsWith("project.json")) published.push(String(target));
				return native.rename(source, target);
			},
		});
		const project = await harness.createProject(repository);
		const note = await Effect.runPromise(
			repository.createNoteFx({
				projectId: project.projectId,
				content: "Keep",
				itemUids: [],
				resourceUids: [],
			}),
		);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Missing root.");
		await Effect.runPromise(repository.awaitIdleFx);
		published.length = 0;
		const version = {
			major: 3,
			minor: 7,
			suffix: "candidate",
		};
		await Effect.runPromise(
			repository.saveBuildVersionFx({
				projectId: project.projectId,
				version,
			}),
		);
		await Effect.runPromise(repository.awaitIdleFx);
		expect(published).toEqual([
			join(root, "project.json"),
		]);
		expect(JSON.parse(await readFile(join(root, "project.json"), "utf8"))).toMatchObject({
			version,
			revision: project.revision,
			notes: {
				[note.noteId]: {
					content: note.content,
				},
			},
		});
		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.readProjectFx(project.projectId))).toEqual({
			...project,
			version,
		});
		expect(await Effect.runPromise(reopened.listNotesFx(project.projectId))).toEqual([
			note,
		]);
	});
	it("retains accepted memory state and retries output version after failed snapshot persistence", async () => {
		const nodeFileSystem = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		let fail = false;
		const repository = await harness.openRepository({
			...nodeFileSystem,
			rename: (source, target) => {
				if (fail && basename(String(target)) === "project.json") {
					fail = false;
					return Effect.fail(
						PlatformError.systemError({
							_tag: "Unknown",
							module: "FileSystem",
							method: "rename",
							description: "Injected version publication failure",
						}),
					);
				}
				return nodeFileSystem.rename(source, target);
			},
		});
		const project = await harness.createProject(repository);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Missing root.");
		const before = await readFile(join(root, "project.json"));
		fail = true;
		await Effect.runPromise(
			repository.saveBuildVersionFx({
				projectId: project.projectId,
				version: {
					major: 2,
					minor: 0,
				},
			}),
		);
		await expect(Effect.runPromise(repository.awaitIdleFx)).rejects.toMatchObject({
			operation: "await-idle",
		});
		expect(await readFile(join(root, "project.json"))).toEqual(before);
		await expect(access(join(root, "project.json.pending"))).rejects.toMatchObject({
			code: "ENOENT",
		});
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual({
			...project,
			version: {
				major: 2,
				minor: 0,
			},
		});
		await Effect.runPromise(repository.awaitIdleFx);
		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.readProjectFx(project.projectId))).toEqual({
			...project,
			version: {
				major: 2,
				minor: 0,
			},
		});
	});
});
