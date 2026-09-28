import type { IpcMainInvokeEvent } from "electron";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { registerEditorMcpPreferencesIpcFx } from "~electron/main/editor-mcp/ipc/registerEditorMcpPreferencesIpcFx";
import type { EditorBoardMcpBridge } from "~electron/main/editor-mcp/fx/createEditorBoardMcpBridgeFx";
import {
	createEvent,
	createOwnership,
	createTrustedRenderer,
} from "./registerEditorMcpPreferencesIpc.test/fixture";

const electron = vi.hoisted(() => {
	const handlers = new Map<string, (event: unknown, candidate?: unknown) => unknown>();
	let willQuit: (() => void) | undefined;
	return {
		handlers,
		module: {
			app: {
				once: (event: string, listener: () => void) => {
					if (event === "will-quit") willQuit = listener;
				},
			},
			ipcMain: {
				handle: (
					channel: string,
					listener: (event: unknown, candidate?: unknown) => unknown,
				) => handlers.set(channel, listener),
				removeHandler: (channel: string) => handlers.delete(channel),
			},
		},
		reset: () => {
			willQuit?.();
			willQuit = undefined;
			handlers.clear();
		},
	};
});

vi.mock("electron", () => electron.module);

const invoke = (event: IpcMainInvokeEvent, channel: string, candidate?: unknown) => {
	const handler = electron.handlers.get(channel);
	if (handler === undefined) throw new Error(`Missing IPC handler ${channel}.`);
	return handler(event, candidate);
};

afterEach(() => electron.reset());

const boardMcpBridge: EditorBoardMcpBridge = {
	setOwnerFn: () => undefined,
	clearOwnerFn: () => undefined,
	runFx: () =>
		Effect.succeed({
			text: "",
			screenshots: [],
		}),
	closeFn: () => undefined,
};

describe("registerEditorMcpPreferencesIpcFx", () => {
	it("validates commands and propagates configuration rejection", async () => {
		const ownership = createOwnership(true);
		const { event } = createEvent();
		Effect.runSync(
			registerEditorMcpPreferencesIpcFx({
				boardMcpBridge,
				trustedRenderer: createTrustedRenderer(),
				ownership,
			}),
		);

		await expect(
			invoke(event, SerakkiElectronApi.channels.editorMcpConfigure, {
				type: "port",
				port: 32_311,
			}),
		).rejects.toThrow("Stop Local and Remote MCP");
		expect(vi.mocked(ownership.configureFx).mock.calls[0]?.[0]).toEqual({
			type: "port",
			port: 32_311,
		});
		await expect(
			invoke(event, SerakkiElectronApi.channels.editorMcpConfigure, {
				type: "ngrok",
				authtoken: " ngrok-token ",
				domain: " STABLE-EXAMPLE.NGROK-FREE.APP ",
			}),
		).resolves.toBeDefined();
		expect(vi.mocked(ownership.configureFx).mock.calls[1]?.[0]).toEqual({
			type: "ngrok",
			authtoken: "ngrok-token",
			domain: "stable-example.ngrok-free.app",
		});
		await expect(
			invoke(event, SerakkiElectronApi.channels.editorMcpConfigure, {
				type: "ngrok",
				authtoken: "ngrok-token",
				domain: "https://stable-example.ngrok-free.app/path",
			}),
		).rejects.toBeDefined();
		expect(ownership.configureFx).toHaveBeenCalledTimes(2);
		await expect(
			invoke(event, SerakkiElectronApi.channels.editorMcpCommand, "start-everything"),
		).rejects.toBeDefined();
	});

	it("validates and owns one trusted renderer project context", async () => {
		const ownership = createOwnership();
		const { event, sender } = createEvent();
		Effect.runSync(
			registerEditorMcpPreferencesIpcFx({
				boardMcpBridge,
				trustedRenderer: createTrustedRenderer(),
				ownership,
			}),
		);

		await expect(
			invoke(event, SerakkiElectronApi.channels.editorMcpProjectContextSet, "project-one"),
		).resolves.toBeUndefined();
		expect(ownership.readProjectContextFn()).toBe("project-one");
		await expect(
			invoke(
				event,
				SerakkiElectronApi.channels.editorMcpProjectContextClear,
				"another-project",
			),
		).resolves.toBeUndefined();
		expect(ownership.readProjectContextFn()).toBe("project-one");
		await expect(
			invoke(event, SerakkiElectronApi.channels.editorMcpProjectContextClear, "project-one"),
		).resolves.toBeUndefined();
		expect(ownership.readProjectContextFn()).toBeUndefined();

		await expect(
			invoke(event, SerakkiElectronApi.channels.editorMcpProjectContextSet, ""),
		).rejects.toBeDefined();
		expect(ownership.readProjectContextFn()).toBeUndefined();

		await invoke(event, SerakkiElectronApi.channels.editorMcpProjectContextSet, "project-one");
		sender.emit(
			"did-start-navigation",
			{},
			"serakki://app/editor/project-one/mcp/server",
			true,
			true,
		);
		expect(ownership.readProjectContextFn()).toBe("project-one");
		sender.emit("did-start-navigation", {}, "serakki://app/frame", false, false);
		expect(ownership.readProjectContextFn()).toBe("project-one");
		sender.emit("did-start-navigation", {}, "serakki://app/main-menu", false, true);
		expect(ownership.readProjectContextFn()).toBeUndefined();
		await invoke(event, SerakkiElectronApi.channels.editorMcpProjectContextSet, "project-two");
		sender.emit("destroyed");
		expect(ownership.readProjectContextFn()).toBeUndefined();
	});

	it("rejects project context changes from an untrusted renderer", async () => {
		const ownership = createOwnership();
		const { event } = createEvent();
		Effect.runSync(
			registerEditorMcpPreferencesIpcFx({
				boardMcpBridge,
				trustedRenderer: createTrustedRenderer(false),
				ownership,
			}),
		);

		await expect(
			invoke(event, SerakkiElectronApi.channels.editorMcpProjectContextSet, "project-one"),
		).rejects.toThrow("authorize MCP context test renderer");
		expect(ownership.readProjectContextFn()).toBeUndefined();
	});
});
