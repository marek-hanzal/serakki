import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect, Exit, Fiber } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { prepareVisualResourceFileFx } from "~/game-config-resource/fx/prepareVisualResourceFileFx";
import { importEditorSelectedResourceFilesFx } from "~/resource-authoring/fx/importEditorSelectedResourceFilesFx";
import { createTestPngBytes } from "~test/game-directory-support/fn/createTestPngBytes";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";

vi.mock("node:fs/promises", async (importOriginal) => {
	const original = await importOriginal<typeof import("node:fs/promises")>();
	return {
		...original,
		mkdtemp: vi.fn(original.mkdtemp),
		rm: vi.fn(original.rm),
	};
});
vi.mock("~/game-config-resource/fx/prepareVisualResourceFileFx", async (importOriginal) => {
	const original =
		await importOriginal<
			typeof import("~/game-config-resource/fx/prepareVisualResourceFileFx")
		>();
	return {
		...original,
		prepareVisualResourceFileFx: vi.fn(original.prepareVisualResourceFileFx),
	};
});

const nativeFs = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
const abandonedRoots: string[] = [];
let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-import-lifecycle-");
});
afterEach(async () => {
	for (const root of abandonedRoots.splice(0))
		await nativeFs.rm(root, {
			recursive: true,
			force: true,
		});
	await harness.close();
});

const rejectCleanupFn = () =>
	vi.mocked(rm).mockImplementationOnce(async (path) => {
		abandonedRoots.push(String(path));
		throw Object.assign(new Error("cleanup denied"), {
			code: "EACCES",
		});
	});

describe("resource import staging ownership", () => {
	it("publishes an accepted import even when best-effort staging cleanup is rejected", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const source = join(harness.temporaryDirectory, "gem.png");
		await writeFile(source, createTestPngBytes());
		rejectCleanupFn();
		const imported = await Effect.runPromise(
			importEditorSelectedResourceFilesFx({
				files: [
					{
						name: "gem.png",
						path: source,
					},
				],
				projectId: project.projectId,
				repository,
				type: "artwork",
			}),
		);
		expect(imported.project.revision).toBeGreaterThan(project.revision);
		expect(imported.resources).toHaveLength(1);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			imported.project,
		);
	});

	it("preserves the sole typed admission failure when staging cleanup also fails", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const rejection = new ProjectRepositoryError({
			operation: "upsert-resource",
			message: "visual rejected",
		});
		vi.mocked(prepareVisualResourceFileFx).mockReturnValueOnce(Effect.fail(rejection));
		rejectCleanupFn();
		const exit = await Effect.runPromiseExit(
			importEditorSelectedResourceFilesFx({
				files: [
					{
						name: "gem.png",
						path: "unused.png",
					},
				],
				projectId: project.projectId,
				repository,
				type: "artwork",
			}),
		);
		expect(Exit.isFailure(exit) && exit.cause.reasons).toEqual([
			expect.objectContaining({
				_tag: "Fail",
				error: expect.objectContaining({
					message: "visual rejected",
				}),
			}),
		]);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
	});

	it("cleans a late temporary-directory acquisition before interrupted import settles", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		let resumeFn: (() => void) | undefined;
		let startedFn: (() => void) | undefined;
		const started = new Promise<void>((resolve) => {
			startedFn = resolve;
		});
		vi.mocked(mkdtemp).mockImplementationOnce(async (prefix) => {
			const root = await nativeFs.mkdtemp(prefix);
			startedFn?.();
			await new Promise<void>((resolve) => {
				resumeFn = resolve;
			});
			return root;
		});
		const fiber = Effect.runFork(
			importEditorSelectedResourceFilesFx({
				files: [
					{
						name: "gem.png",
						path: "unused.png",
					},
				],
				projectId: project.projectId,
				repository,
				type: "artwork",
			}),
		);
		await started;
		let settled = false;
		const interrupted = Effect.runPromise(Fiber.interrupt(fiber)).then(() => {
			settled = true;
		});
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(settled).toBe(false);
		resumeFn?.();
		await interrupted;
		expect(rm).toHaveBeenCalledOnce();
		expect(prepareVisualResourceFileFx).not.toHaveBeenCalled();
	});

	it("joins uncancellable native visual output before deleting its staging directory", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		let resumeFn: (() => void) | undefined;
		let startedFn: (() => void) | undefined;
		const started = new Promise<void>((resolve) => {
			startedFn = resolve;
		});
		vi.mocked(prepareVisualResourceFileFx).mockImplementationOnce(({ target }) =>
			Effect.tryPromise({
				try: async () => {
					startedFn?.();
					await new Promise<void>((resolve) => {
						resumeFn = resolve;
					});
					await writeFile(target, createTestPngBytes());
					return {
						path: target,
						size: 1,
					};
				},
				catch: (cause) =>
					new Error("native output failed", {
						cause,
					}),
			}),
		);
		const fiber = Effect.runFork(
			importEditorSelectedResourceFilesFx({
				files: [
					{
						name: "gem.png",
						path: "unused.png",
					},
				],
				projectId: project.projectId,
				repository,
				type: "artwork",
			}),
		);
		await started;
		let settled = false;
		const interrupted = Effect.runPromise(Fiber.interrupt(fiber)).then(() => {
			settled = true;
		});
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(settled).toBe(false);
		expect(rm).not.toHaveBeenCalled();
		resumeFn?.();
		await interrupted;
		expect(rm).toHaveBeenCalledOnce();
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
	});
});
