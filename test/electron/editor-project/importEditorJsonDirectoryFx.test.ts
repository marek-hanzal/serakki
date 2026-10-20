import type { BrowserWindow } from "electron";
import { Effect } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { importEditorJsonDirectoryFx } from "~electron/main/editor-project/importEditorJsonDirectoryFx";
import { createEditorProjectIpcRepository } from "./ipc/support/createEditorProjectIpcRepository";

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

describe("importEditorJsonDirectoryFx", () => {
	it("treats a canceled directory chooser as a no-op", async () => {
		const repository = createEditorProjectIpcRepository();
		electron.showOpenDialog.mockResolvedValue({
			canceled: true,
			filePaths: [],
		});

		await expect(
			Effect.runPromise(
				importEditorJsonDirectoryFx({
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
