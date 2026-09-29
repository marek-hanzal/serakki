import type { IpcMainInvokeEvent } from "electron";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { DiagnosticLog } from "~electron/main/diagnostics/createDiagnosticLogFx";
import { registerEditorProjectIpcFx } from "~electron/main/editor-project/ipc/registerEditorProjectIpcFx";
import type { TrustedRenderer } from "~electron/main/security/TrustedRenderer";
import {
	createEditorProjectIpcRepository,
	editorProjectIpcNote,
} from "./support/createEditorProjectIpcRepository";

const electron = vi.hoisted(() => {
	const handlers = new Map<string, (event: unknown, candidate?: unknown) => unknown>();
	let willQuit: (() => void) | undefined;
	return {
		handlers,
		getWillQuit: () => willQuit,
		module: {
			app: {
				once: (_event: string, listener: () => void) => (willQuit = listener),
			},
			ipcMain: {
				handle: (
					channel: string,
					listener: (event: unknown, candidate?: unknown) => unknown,
				) => handlers.set(channel, listener),
				removeHandler: (channel: string) => handlers.delete(channel),
			},
		},
	};
});

vi.mock("electron", () => electron.module);

const event = {
	senderFrame: {
		url: "serakki://app/editor/project-one/notes",
	},
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: The test invokes a mocked Electron IPC handler and supplies only the sender frame consumed at this boundary.
} as IpcMainInvokeEvent;
const trustedRenderer: TrustedRenderer = {
	isTrustedUrlFn: () => true,
	isTrustedIpcSenderFn: () => true,
	assertTrustedIpcSenderFx: () => Effect.void,
	registerWindowFx: () => Effect.void,
};
const diagnostics = {
	directoryPath: "/tmp/serakki-diagnostics",
	writeFx: () => Effect.void,
	writeEditorMcpFx: () => Effect.void,
	writeApplicationFx: () => Effect.void,
	readLastGameFx: Effect.succeed(null),
	snapshotFx: Effect.succeed([]),
	openDirectoryFx: Effect.void,
	closeFx: Effect.void,
} satisfies DiagnosticLog;
const invoke = (channel: string, candidate?: unknown) => {
	const handler = electron.handlers.get(channel);
	if (handler === undefined) throw new Error(`Missing IPC handler ${channel}.`);
	return handler(event, candidate);
};

afterEach(() => {
	electron.getWillQuit()?.();
	electron.handlers.clear();
});

describe("editor project-note IPC", () => {
	it("validates and forwards the complete note CRUD boundary", async () => {
		const repository = createEditorProjectIpcRepository();
		Effect.runSync(
			registerEditorProjectIpcFx({
				diagnostics,
				ownership: {
					type: "ready",
					repository,
				},
				trustedRenderer,
			}),
		);
		const key = {
			projectId: "project-one",
			noteId: editorProjectIpcNote.noteId,
			expectedUpdatedAtMs: editorProjectIpcNote.updatedAtMs,
		};

		await expect(
			invoke(SerakkiElectronApi.channels.editorNoteList, key.projectId),
		).resolves.toEqual({
			type: "success",
			value: [
				editorProjectIpcNote,
			],
		});
		await expect(
			invoke(SerakkiElectronApi.channels.editorNoteCreate, {
				projectId: key.projectId,
				content: "  New note  ",
				itemUids: [
					"water",
				],
				resourceUids: [],
			}),
		).resolves.toMatchObject({
			type: "success",
			value: {
				content: "New note",
				itemUids: [
					"water",
				],
				resourceUids: [],
			},
		});
		await expect(
			invoke(SerakkiElectronApi.channels.editorNoteUpdate, {
				...key,
				content: "Updated note",
				itemUids: [
					"water",
				],
				resourceUids: [],
			}),
		).resolves.toMatchObject({
			type: "success",
			value: {
				projectId: key.projectId,
				noteId: key.noteId,
				content: "Updated note",
				itemUids: [
					"water",
				],
				resourceUids: [],
			},
		});
		await expect(invoke(SerakkiElectronApi.channels.editorNoteDelete, key)).resolves.toEqual({
			type: "success",
			value: undefined,
		});

		expect(repository.listNotesFx).toHaveBeenCalledWith(key.projectId);
		expect(repository.createNoteFx).toHaveBeenCalledWith({
			projectId: key.projectId,
			content: "New note",
			itemUids: [
				"water",
			],
			resourceUids: [],
		});
		expect(repository.updateNoteFx).toHaveBeenCalledWith({
			...key,
			content: "Updated note",
			itemUids: [
				"water",
			],
			resourceUids: [],
		});
		expect(repository.deleteNoteFx).toHaveBeenCalledWith(key);
	});

	it("rejects malformed note content before reporting unavailable ownership", async () => {
		Effect.runSync(
			registerEditorProjectIpcFx({
				diagnostics,
				ownership: {
					type: "unavailable",
					message: "Editor database could not be opened.",
				},
				trustedRenderer,
			}),
		);

		await expect(
			invoke(SerakkiElectronApi.channels.editorNoteCreate, {
				projectId: "project-one",
				content: "   ",
				itemUids: [],
			}),
		).resolves.toMatchObject({
			type: "failure",
			error: {
				operation: "create-note",
				message: "The editor project request is invalid.",
			},
		});
	});
});
