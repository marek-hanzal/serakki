import { readdir } from "node:fs/promises";
import { Deferred, Effect } from "effect";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { ElectronMainRuntime } from "~electron/main/ElectronMainRuntime";
import {
	editorProjectIpcBuild,
	editorProjectIpcProject,
} from "./support/createEditorProjectIpcRepository";
import { createNativeProjectSessionFn } from "./registerEditorProjectIpc.session.test/fixture";

const native = vi.hoisted(() => {
	const handlers = new Map<string, (event: unknown, candidate?: unknown) => unknown>();
	const windows = new Map<unknown, unknown>();
	const appListeners = new Map<string, () => void>();
	const showOpenDialog =
		vi.fn<
			() => Promise<{
				canceled: boolean;
				filePaths: string[];
			}>
		>();
	return {
		handlers,
		windows,
		appListeners,
		showOpenDialog,
		module: {
			app: {
				isPackaged: false,
				once: (event: string, listener: () => void) => appListeners.set(event, listener),
			},
			BrowserWindow: {
				fromWebContents: (sender: unknown) => windows.get(sender) ?? null,
			},
			ipcMain: {
				handle: (
					channel: string,
					handler: (event: unknown, candidate?: unknown) => unknown,
				) => handlers.set(channel, handler),
				removeHandler: (channel: string) => handlers.delete(channel),
			},
			dialog: {
				showOpenDialog,
			},
			shell: {
				openExternal: vi.fn(async () => {}),
				openPath: vi.fn(async () => ""),
			},
		},
	};
});
vi.mock("electron", () => native.module);

beforeEach(() => native.showOpenDialog.mockReset());
afterEach(() => {
	native.handlers.clear();
	native.windows.clear();
	native.appListeners.clear();
});
afterAll(() => ElectronMainRuntime.dispose());

const holdDialogFn = (root: string) => {
	let confirmFn = () => {};
	let openedFn = () => {};
	const opened = new Promise<void>((resolve) => {
		openedFn = resolve;
	});
	const selection = new Promise<{
		canceled: boolean;
		filePaths: string[];
	}>((resolve) => {
		confirmFn = () =>
			resolve({
				canceled: false,
				filePaths: [
					root,
				],
			});
	});
	native.showOpenDialog.mockImplementationOnce(() => {
		openedFn();
		return selection;
	});
	return {
		opened,
		confirmFn,
	};
};

const requests = [
	{
		name: "import",
		channel: SerakkiElectronApi.channels.editorProjectImportJsonDirectory,
		candidate: undefined,
	},
	{
		name: "source export",
		channel: SerakkiElectronApi.channels.editorProjectExportJsonDirectory,
		candidate: "project-one",
	},
	{
		name: "Build export",
		channel: SerakkiElectronApi.channels.editorProjectBuildSave,
		candidate: {
			projectId: editorProjectIpcBuild.projectId,
			expectedRevision: editorProjectIpcBuild.revision,
			contentHash: editorProjectIpcBuild.contentHash,
		},
	},
] as const;

it.each(requests)(
	"rejects a pending $name dialog after takeover before repository execution or output",
	async ({ channel, candidate }) => {
		const owner = await createNativeProjectSessionFn(native);
		const dialog = holdDialogFn(owner.selectedRoot);
		try {
			const pending = owner.invokeFn(channel, candidate);
			await dialog.opened;
			const successor = crypto.randomUUID();
			await Effect.runPromise(owner.clients.openFx(successor, () => Effect.void));
			expect(owner.clients.isActiveFn(successor)).toBe(true);
			dialog.confirmFn();
			await expect(pending).resolves.toMatchObject({
				type: "failure",
				error: {
					message: "The native application session was replaced.",
				},
			});
			expect(owner.executions).toEqual([]);
			await expect(readdir(owner.selectedRoot)).resolves.toEqual([]);
		} finally {
			dialog.confirmFn();
			await owner.closeFn();
		}
	},
);

it("waits for an already admitted import to settle before activating the next app owner", async () => {
	const owner = await createNativeProjectSessionFn(native);
	const dialog = holdDialogFn(owner.selectedRoot);
	const entered = Effect.runSync(Deferred.make<void>());
	const committed = Effect.runSync(Deferred.make<void>());
	const events: string[] = [];
	vi.mocked(owner.repository.openProjectFx).mockImplementation(() =>
		Effect.sync(() => {
			events.push("import-started");
		}).pipe(
			Effect.andThen(Deferred.succeed(entered, undefined)),
			Effect.andThen(Deferred.await(committed)),
			Effect.andThen(
				Effect.sync(() => {
					events.push("import-committed");
					return editorProjectIpcProject;
				}),
			),
		),
	);
	try {
		const pending = owner.invokeFn(
			SerakkiElectronApi.channels.editorProjectImportJsonDirectory,
		);
		await dialog.opened;
		dialog.confirmFn();
		await Effect.runPromise(Deferred.await(entered));
		const successor = crypto.randomUUID();
		const takingOver = Effect.runPromise(
			Effect.sync(() => {
				events.push("takeover-requested");
			}).pipe(
				Effect.andThen(
					owner.clients.openFx(successor, () =>
						Effect.sync(() => {
							events.push("takeover-activated");
						}),
					),
				),
			),
		);
		expect(events).toEqual([
			"import-started",
			"takeover-requested",
		]);
		expect(owner.clients.isActiveFn(owner.id)).toBe(true);
		Effect.runSync(Deferred.succeed(committed, undefined));
		await expect(pending).resolves.toMatchObject({
			type: "success",
		});
		await expect(takingOver).resolves.toBe(true);
		expect(events).toEqual([
			"import-started",
			"takeover-requested",
			"import-committed",
			"takeover-activated",
		]);
		expect(owner.clients.isActiveFn(successor)).toBe(true);
	} finally {
		dialog.confirmFn();
		Effect.runSync(Deferred.succeed(committed, undefined));
		await owner.closeFn();
	}
});

it("keeps a pending dialog invalid when the window rebinds back to its original active identity", async () => {
	const owner = await createNativeProjectSessionFn(native);
	const dialog = holdDialogFn(owner.selectedRoot);
	try {
		const pending = owner.invokeFn(
			SerakkiElectronApi.channels.editorProjectImportJsonDirectory,
		);
		await dialog.opened;
		await owner.bindFn(crypto.randomUUID());
		await owner.bindFn(owner.id);
		expect(owner.clients.isActiveFn(owner.id)).toBe(true);
		dialog.confirmFn();
		await expect(pending).resolves.toMatchObject({
			type: "failure",
			error: {
				message: "The native application session was replaced.",
			},
		});
		expect(owner.executions).toEqual([]);
	} finally {
		dialog.confirmFn();
		await owner.closeFn();
	}
});

it("retains a pending native intent across SSE generation changes within the same app identity", async () => {
	const owner = await createNativeProjectSessionFn(native);
	const dialog = holdDialogFn(owner.selectedRoot);
	try {
		const pending = owner.invokeFn(
			SerakkiElectronApi.channels.editorProjectImportJsonDirectory,
		);
		await dialog.opened;
		owner.clients.disconnectFn(owner.client);
		const reconnected = owner.clients.connectFn(owner.id);
		expect(reconnected.generation).not.toBe(owner.client.generation);
		dialog.confirmFn();
		await expect(pending).resolves.toMatchObject({
			type: "success",
			value: {
				projectId: "project-one",
			},
		});
		expect(owner.executions).toEqual([
			"import",
		]);
	} finally {
		dialog.confirmFn();
		await owner.closeFn();
	}
});
