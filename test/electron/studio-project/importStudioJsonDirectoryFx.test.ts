import type { BrowserWindow } from "electron";
import { Effect } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { importStudioJsonDirectoryFx } from "~electron/main/studio-project/importStudioJsonDirectoryFx";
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
beforeEach(() => {
	electron.showOpenDialog.mockReset();
});

describe("importStudioJsonDirectoryFx", () => {
	it("treats a canceled directory chooser as a no-op", async () => {
		const repository = createStudioProjectIpcRepository();
		electron.showOpenDialog.mockResolvedValue({
			canceled: true,
			filePaths: [],
		});

		await expect(
			Effect.runPromise(
				importStudioJsonDirectoryFx({
					client: {
						withActiveFx: (operation) => operation,
					},
					repository,
					window,
				}),
			),
		).resolves.toBeNull();
		expect(repository.openProjectFx).not.toHaveBeenCalled();
	});
});
