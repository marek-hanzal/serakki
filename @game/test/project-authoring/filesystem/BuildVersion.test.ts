import * as NodeServices from "@effect/platform-node/NodeServices";
import { access, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { Cause, Effect, Exit, FileSystem, PlatformError } from "effect";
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
		let failCleanup = false;
		const publicationError = PlatformError.systemError({
			_tag: "Unknown",
			module: "FileSystem",
			method: "rename",
			description: "Injected version publication failure",
		});
		const cleanupError = PlatformError.systemError({
			_tag: "Unknown",
			module: "FileSystem",
			method: "remove",
			description: "Injected pending snapshot cleanup failure",
		});
		const repository = await harness.openRepository({
			...nodeFileSystem,
			rename: (source, target) => {
				if (fail && basename(String(target)) === "project.json") {
					fail = false;
					return Effect.fail(publicationError);
				}
				return nodeFileSystem.rename(source, target);
			},
			remove: (path, options) =>
				Effect.suspend(() => {
					if (failCleanup && basename(String(path)) === "project.json.pending") {
						failCleanup = false;
						return Effect.fail(cleanupError);
					}
					return nodeFileSystem.remove(path, options);
				}),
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
		fail = true;
		failCleanup = true;
		const failed = await Effect.runPromiseExit(repository.awaitIdleFx);
		if (Exit.isSuccess(failed)) throw new Error("Snapshot publication unexpectedly succeeded.");
		const fatal = failed.cause.reasons.find(Cause.isDieReason);
		if (fatal === undefined || !Cause.isCause(fatal.defect))
			throw new Error("Publication and cleanup Cause was not retained.");
		const failures = fatal.defect.reasons.filter(Cause.isFailReason);
		expect(failures).toHaveLength(2);
		expect(failures[0]?.error).toBe(publicationError);
		expect(failures[1]?.error).toBe(cleanupError);
		expect(await readFile(join(root, "project.json"))).toEqual(before);
		expect(
			JSON.parse(await readFile(join(root, "project.json.pending"), "utf8")),
		).toMatchObject({
			version: {
				major: 2,
				minor: 0,
			},
		});
		await Effect.runPromise(repository.awaitIdleFx);
		await expect(access(join(root, "project.json.pending"))).rejects.toMatchObject({
			code: "ENOENT",
		});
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
