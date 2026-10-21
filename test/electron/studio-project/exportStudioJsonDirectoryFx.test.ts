import * as NodeServices from "@effect/platform-node/NodeServices";
import type { BrowserWindow } from "electron";
import { Effect, Semaphore, FileSystem } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { vi } from "vitest";

import { exportStudioJsonDirectoryFx } from "~electron/main/studio-project/exportStudioJsonDirectoryFx";

import { createStudioProjectIpcRepository } from "./ipc/support/createStudioProjectIpcRepository";

const electron = vi.hoisted(() => ({
	showOpenDialog: vi.fn(),
}));

vi.mock("electron", () => ({
	dialog: {
		showOpenDialog: electron.showOpenDialog,
	},
}));

// biome-ignore lint/nursery/noUnsafeTypeAssertion: The dialog is mocked and only receives this parent identity; a real BrowserWindow cannot be constructed in the headless test process.
const window = {} as BrowserWindow;

describe("exportStudioJsonDirectoryFx", () => {
	it.effect("does not touch the repository or destination when selection is canceled", () =>
		Effect.gen(function* () {
			const fileSystem = yield* FileSystem.FileSystem;
			const destination = yield* fileSystem.makeTempDirectoryScoped();
			const repository = createStudioProjectIpcRepository();
			electron.showOpenDialog.mockResolvedValue({
				canceled: true,
				filePaths: [],
			});

			expect(
				yield* exportStudioJsonDirectoryFx({
					client: {
						withActiveFx: (operation) => operation,
					},
					sourceTransfers: Effect.runSync(Semaphore.make(1)),
					projectId: "project-one",
					repository,
					window,
				}),
			).toBeNull();
			expect(repository.readProjectRootFx).not.toHaveBeenCalled();
			expect(yield* fileSystem.readDirectory(destination)).toEqual([]);
		}).pipe(Effect.provide(NodeServices.layer)),
	);
});
