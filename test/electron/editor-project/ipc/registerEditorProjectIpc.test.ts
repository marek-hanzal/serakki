import type { IpcMainInvokeEvent } from "electron";
import { Effect, Semaphore } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { ElectronMainError } from "~electron/main/ElectronMainError";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { registerEditorProjectIpcFx } from "~electron/main/editor-project/ipc/registerEditorProjectIpcFx";
import type { TrustedRenderer } from "~electron/main/security/TrustedRenderer";
import { createEditorProjectIpcRepository } from "./support/createEditorProjectIpcRepository";

const sourceExport = vi.hoisted(
	(): {
		effect: unknown;
	} => ({
		effect: undefined,
	}),
);

const completedSourceExport = {
	json: 9,
	resources: 3,
	revision: 4,
	root: "/tmp/source",
};
const writeApplicationLog = vi.fn();
const diagnostics = {
	directoryPath: "/tmp/serakki-diagnostics",
	writeFx: () => Effect.void,
	writeEditorMcpFx: () => Effect.void,
	writeApplicationFx: (record) => Effect.sync(() => writeApplicationLog(record)),
	readLastGameFx: Effect.succeed(null),
	snapshotFx: Effect.succeed([]),
	openDirectoryFx: Effect.void,
	closeFx: Effect.void,
} satisfies DiagnosticLog;

vi.mock("~electron/main/editor-project/exportEditorJsonDirectoryFx", () => ({
	exportEditorJsonDirectoryFx: () => sourceExport.effect,
}));

const electron = vi.hoisted(() => {
	const handlers = new Map<string, (event: unknown, candidate?: unknown) => unknown>();
	const appListeners = new Map<string, () => void>();
	const editorWindow = {
		isDestroyed: vi.fn(() => false),
		webContents: {
			send: vi.fn(),
		},
	};
	return {
		appListeners,
		editorWindow,
		handlers,
		module: {
			app: {
				getAppPath: () => "/protected/serakki",
				getPath: (name: string) => `/protected/${name}`,
				once: (event: string, listener: () => void) => appListeners.set(event, listener),
			},
			BrowserWindow: {
				fromWebContents: () => editorWindow,
			},
			ipcMain: {
				handle: (
					channel: string,
					listener: (event: unknown, candidate?: unknown) => unknown,
				) => handlers.set(channel, listener),
				removeHandler: (channel: string) => handlers.delete(channel),
			},
			shell: {
				openPath: vi.fn(async () => ""),
			},
			dialog: {
				showMessageBox: vi.fn(),
				showOpenDialog: vi.fn(async () => ({
					canceled: true,
					filePaths: [],
				})),
				showSaveDialog: vi.fn(async () => ({
					canceled: true,
				})),
			},
		},
	};
});

vi.mock("electron", () => electron.module);

const event = {
	sender: {},
	senderFrame: {
		url: "serakki://app/games",
	},
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: The mocked trust guard consumes only senderFrame URL; no native IPC event exists in this headless test.
} as IpcMainInvokeEvent;
const createTrustedRenderer = (trusted = true): TrustedRenderer => ({
	rendererUrl: "http://127.0.0.1:32310/",
	isTrustedUrlFn: () => trusted,
	isTrustedIpcSenderFn: () => trusted,
	assertTrustedIpcSenderFx: () =>
		trusted
			? Effect.void
			: Effect.fail(
					new ElectronMainError({
						operation: "authorize editor test renderer",
						cause: "untrusted",
					}),
				),
	registerWindowFx: () => Effect.void,
});
const invoke = (channel: string, candidate?: unknown) => {
	const handler = electron.handlers.get(channel);
	if (handler === undefined) throw new Error(`Missing IPC handler ${channel}.`);
	return handler(event, candidate);
};
const register = (
	ownership: EditorProjectServiceOwnership,
	trustedRenderer = createTrustedRenderer(),
) =>
	Effect.runSync(
		registerEditorProjectIpcFx({
			captureClientFn: () => ({
				withActiveFx: (operation) => operation,
			}),
			diagnostics,
			sourceTransfers: Effect.runSync(Semaphore.make(1)),
			ownership,
			trustedRenderer,
		}),
	);

const projectChannels = [
	SerakkiElectronApi.channels.editorProjectBuildSave,
	SerakkiElectronApi.channels.editorProjectExportJsonDirectory,
	SerakkiElectronApi.channels.editorProjectImportJsonDirectory,
	SerakkiElectronApi.channels.editorProjectOpenDirectory,
];
beforeEach(() => {
	sourceExport.effect = Effect.succeed(completedSourceExport);
	writeApplicationLog.mockClear();
	electron.module.shell.openPath.mockClear();
});
afterEach(() => {
	electron.appListeners.get("will-quit")?.();
	electron.appListeners.clear();
	electron.handlers.clear();
});
describe("native Editor project IPC", () => {
	it("authorizes every native handler before repository or OS actions", async () => {
		const repository = createEditorProjectIpcRepository();
		register(
			{
				type: "ready",
				repository,
			},
			createTrustedRenderer(false),
		);
		for (const channel of projectChannels)
			await expect(invoke(channel, {})).rejects.toThrow("authorize editor test renderer");
		expect(repository.readProjectFx).not.toHaveBeenCalled();
	});
	it("opens only an exact project root currently listed as invalid", async () => {
		const repository = {
			...createEditorProjectIpcRepository(),
			listProjectsFx: Effect.succeed([
				{
					type: "invalid" as const,
					root: "/projects/broken",
					title: "broken",
					validationError: "game.json is invalid",
				},
			]),
		};
		register({
			type: "ready",
			repository,
		});

		await expect(
			invoke(SerakkiElectronApi.channels.editorProjectOpenDirectory, "/projects/forged"),
		).resolves.toMatchObject({
			type: "failure",
			error: {
				operation: "open-project-directory",
			},
		});
		expect(electron.module.shell.openPath).not.toHaveBeenCalled();
		await expect(
			invoke(SerakkiElectronApi.channels.editorProjectOpenDirectory, "/projects/broken"),
		).resolves.toEqual({
			type: "success",
			value: undefined,
		});
		expect(electron.module.shell.openPath).toHaveBeenCalledWith("/projects/broken");
	});

	it("preserves unavailable native failures and retires handlers on shutdown", async () => {
		register({
			type: "unavailable",
			message: "Editor storage unavailable.",
		});
		await expect(
			invoke(SerakkiElectronApi.channels.editorProjectOpenDirectory, "/project"),
		).resolves.toMatchObject({
			type: "failure",
			error: {
				operation: "open-project-directory",
				message: "Editor storage unavailable.",
			},
		});
		expect(electron.module.shell.openPath).not.toHaveBeenCalled();
		electron.appListeners.get("will-quit")?.();
		for (const channel of projectChannels) expect(electron.handlers.has(channel)).toBe(false);
	});
});
