import type { BrowserWindow } from "electron";
import { mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Cause, Effect, Exit, PlatformError } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { saveStudioProjectBuildFx } from "~electron/main/studio-project/saveStudioProjectBuildFx";
import { createStudioProjectIpcRepository } from "./ipc/support/createStudioProjectIpcRepository";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";

const electron = vi.hoisted(() => ({
	showOpenDialog: vi.fn(),
}));
const faults = vi.hoisted(() => {
	const state: {
		parent?: string;
		output?: string;
		copy?: Cause.Cause<PlatformError.PlatformError>;
		remove?: Cause.Cause<PlatformError.PlatformError>;
	} = {};
	return state;
});
vi.mock("electron", () => ({
	dialog: {
		showOpenDialog: electron.showOpenDialog,
	},
}));
vi.mock("@effect/platform-node/NodeServices", async (importOriginal) => {
	const original = await importOriginal<typeof import("@effect/platform-node/NodeServices")>();
	const { Effect, FileSystem, Layer } = await import("effect");
	const { dirname } = await import("node:path");
	return {
		...original,
		layer: Layer.effect(
			FileSystem.FileSystem,
			Effect.map(FileSystem.FileSystem, (native) => {
				const fileSystem: import("effect").FileSystem.FileSystem = {
					...native,
					copyFile: (source, target) =>
						Effect.suspend(() => {
							if (
								faults.copy !== undefined &&
								dirname(dirname(target)) === faults.parent &&
								target.endsWith("item-water.avif")
							) {
								faults.output = dirname(target);
								return Effect.failCause(faults.copy);
							}
							return native.copyFile(source, target);
						}),
					remove: (target, options) =>
						Effect.suspend(() =>
							target === faults.output && faults.remove !== undefined
								? Effect.failCause(faults.remove)
								: native.remove(target, options),
						),
				};
				return fileSystem;
			}),
		).pipe(Layer.provideMerge(original.layer)),
	};
});
const request = {
	projectId: "project.local",
	expectedRevision: 1,
	contentHash: "a".repeat(64),
};
// biome-ignore lint/nursery/noUnsafeTypeAssertion: The mocked directory dialog only receives parent identity; a real BrowserWindow is unavailable in this headless test.
const window = {} as BrowserWindow;
let harness: ProjectTestHarness;

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-studio-build-export-");
});
afterEach(async () => {
	electron.showOpenDialog.mockReset();
	faults.parent = undefined;
	faults.output = undefined;
	faults.copy = undefined;
	faults.remove = undefined;
	await harness.close();
});

describe("saveStudioProjectBuildFx", () => {
	it("exports the selected build and retains partial-output cleanup failures without replacing parent content", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository, "project.local");
		const artifact = await Effect.runPromise(
			repository.buildProjectFx({
				projectId: project.projectId,
			}),
		);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Missing built project root.");
		const source = join(root, "build");
		const parent = join(harness.temporaryDirectory, "destination");
		await mkdir(parent);
		await writeFile(join(parent, "keep.txt"), "retained");
		const readBuild = vi.spyOn(repository, "withProjectBuildPathFx");
		const exportRequest = {
			projectId: project.projectId,
			expectedRevision: artifact.revision,
			contentHash: artifact.contentHash,
		};
		electron.showOpenDialog.mockResolvedValue({
			canceled: false,
			filePaths: [
				parent,
			],
		});
		const saveFx = saveStudioProjectBuildFx({
			client: {
				withActiveFx: (operation) => operation,
			},
			repository,
			request: exportRequest,
			window,
		});
		expect(await Effect.runPromise(saveFx)).toBe(true);
		expect(readBuild).toHaveBeenCalledWith(exportRequest, expect.any(Function));
		const exported = (await readdir(parent)).find((entry) => entry !== "keep.txt");
		if (exported === undefined) throw new Error("Expected an exported game directory.");
		const pack = await readFile(join(source, "pack.json"));
		expect(await readFile(join(parent, exported, "pack.json"))).toEqual(pack);
		expect(await readFile(join(parent, exported, "item-water.avif"))).toEqual(
			await readFile(join(source, "item-water.avif")),
		);

		const copyFailure = PlatformError.systemError({
			_tag: "Unknown",
			module: "FileSystem",
			method: "copyFile",
		});
		const cleanupFailure = PlatformError.systemError({
			_tag: "PermissionDenied",
			module: "FileSystem",
			method: "remove",
		});
		const defect = new Error("Export cleanup defect.");
		const cleanupCause = Cause.combine(
			Cause.combine(Cause.fail(cleanupFailure), Cause.die(defect)),
			Cause.interrupt(781),
		);
		faults.parent = await realpath(parent);
		faults.copy = Cause.fail(copyFailure);
		faults.remove = cleanupCause;
		const failed = await Effect.runPromiseExit(saveFx);
		if (Exit.isSuccess(failed)) throw new Error("Failed Build export succeeded.");
		const fatal = failed.cause.reasons.find(Cause.isDieReason);
		if (fatal === undefined || !Cause.isCause(fatal.defect))
			throw new Error("Build export cleanup Cause was lost.");
		const failures = fatal.defect.reasons.filter(Cause.isFailReason);
		expect(failures.map(({ error }) => error)).toEqual([
			copyFailure,
			cleanupFailure,
		]);
		expect(failures[0]?.error).toBe(copyFailure);
		expect(failures[1]?.error).toBe(cleanupFailure);
		expect(fatal.defect.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
		expect(fatal.defect.reasons.find(Cause.isInterruptReason)?.fiberId).toBe(781);
		if (faults.output === undefined) throw new Error("Copy did not reach the selected output.");
		expect(await readFile(join(faults.output, "pack.json"))).toEqual(pack);
		expect(await readFile(join(parent, exported, "pack.json"))).toEqual(pack);
		expect(await readFile(join(parent, "keep.txt"), "utf8")).toBe("retained");
	});
	it("cancels before reading the selected build", async () => {
		const repository = createStudioProjectIpcRepository();
		electron.showOpenDialog.mockResolvedValue({
			canceled: true,
			filePaths: [],
		});
		expect(
			await Effect.runPromise(
				saveStudioProjectBuildFx({
					client: {
						withActiveFx: (operation) => operation,
					},
					repository,
					request,
					window,
				}),
			),
		).toBe(false);
		expect(repository.withProjectBuildPathFx).not.toHaveBeenCalled();
	});
});
