import type { BrowserWindow } from "electron";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { saveEditorProjectBuildFx } from "~electron/main/editor-project/saveEditorProjectBuildFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { createEditorProjectIpcRepository } from "./ipc/support/createEditorProjectIpcRepository";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

const electron = vi.hoisted(() => ({
	showOpenDialog: vi.fn(),
}));
vi.mock("electron", () => ({
	dialog: {
		showOpenDialog: electron.showOpenDialog,
	},
}));
const temporaryRoots: string[] = [];
const request = {
	projectId: "project.local",
	expectedRevision: 1,
	contentHash: "a".repeat(64),
};
// biome-ignore lint/nursery/noUnsafeTypeAssertion: The mocked directory dialog only receives parent identity; a real BrowserWindow is unavailable in this headless test.
const window = {} as BrowserWindow;
const createRootFn = async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-editor-build-export-"));
	temporaryRoots.push(root);
	return root;
};

afterEach(async () => {
	electron.showOpenDialog.mockReset();
	await Promise.all(
		temporaryRoots.splice(0).map((root) =>
			rm(root, {
				force: true,
				recursive: true,
			}),
		),
	);
});

describe("saveEditorProjectBuildFx", () => {
	it("exports the exact selected build as a fresh playable folder without replacing parent content", async () => {
		const root = await createRootFn();
		const source = join(root, "source");
		const parent = join(root, "destination");
		await mkdir(parent);
		await writeFile(join(parent, "keep.txt"), "retained");
		await Effect.runPromise(
			writeTestGameDirectoryFx(source, testGameDirectoryConfig).pipe(
				Effect.provide(NodeServices.layer),
			),
		);
		const repository = createEditorProjectIpcRepository();
		vi.mocked(repository.withProjectBuildPathFx).mockImplementation((_request, useFx) =>
			useFx(source),
		);
		electron.showOpenDialog.mockResolvedValue({
			canceled: false,
			filePaths: [
				parent,
			],
		});
		expect(
			await Effect.runPromise(
				saveEditorProjectBuildFx({
					client: {
						withActiveFx: (operation) => operation,
					},
					repository,
					request,
					window,
				}),
			),
		).toBe(true);
		expect(repository.withProjectBuildPathFx).toHaveBeenCalledWith(
			request,
			expect.any(Function),
		);
		const exported = (await readdir(parent)).find((entry) => entry !== "keep.txt");
		if (exported === undefined) throw new Error("Expected an exported game directory.");
		expect(await readFile(join(parent, exported, "pack.json"))).toEqual(
			await readFile(join(source, "pack.json")),
		);
		expect(await readFile(join(parent, exported, "asset-water.avif"))).toEqual(
			await readFile(join(source, "asset-water.avif")),
		);
		expect(await readFile(join(parent, "keep.txt"), "utf8")).toBe("retained");
	});
	it("cancels before reading the selected build", async () => {
		const repository = createEditorProjectIpcRepository();
		electron.showOpenDialog.mockResolvedValue({
			canceled: true,
			filePaths: [],
		});
		expect(
			await Effect.runPromise(
				saveEditorProjectBuildFx({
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
	it("rejects a stale build after folder selection without publishing output", async () => {
		const parent = await createRootFn();
		await writeFile(join(parent, "keep.txt"), "retained");
		const repository = createEditorProjectIpcRepository();
		vi.mocked(repository.withProjectBuildPathFx).mockReturnValue(
			Effect.fail(
				new ProjectRepositoryError({
					operation: "read-project-build",
					message: "The selected build is stale.",
				}),
			),
		);
		electron.showOpenDialog.mockResolvedValue({
			canceled: false,
			filePaths: [
				parent,
			],
		});
		await expect(
			Effect.runPromise(
				saveEditorProjectBuildFx({
					client: {
						withActiveFx: (operation) => operation,
					},
					repository,
					request,
					window,
				}),
			),
		).rejects.toThrow("The selected build is stale.");
		expect(await readdir(parent)).toEqual([
			"keep.txt",
		]);
	});
});
