import { EventEmitter } from "node:events";
import type { StudioEventSchema } from "~studio/client/schema/StudioEventSchema";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import { Effect, Semaphore } from "effect";
import { vi } from "vitest";
import { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";
import { ElectronMainRuntime } from "~electron/main/ElectronMainRuntime";
import { createStudioDiagnosticLogFx } from "~studio-electron/main/diagnostics/createStudioDiagnosticLogFx";
import { registerStudioProjectIpcFx } from "~studio-electron/main/studio-project/ipc/registerStudioProjectIpcFx";
import { registerBackendClientIpcFx } from "~electron/main/registerBackendClientIpcFx";
import { createTrustedRendererFx } from "~electron/main/security/createTrustedRendererFx";
import { createBackendClientsFx } from "~/client/fx/createBackendClientsFx";
import {
	createStudioProjectIpcRepository,
	studioProjectIpcProject,
} from "../support/createStudioProjectIpcRepository";

export const createNativeProjectSessionFn = async ({
	handlers,
	windows,
	appListeners,
}: {
	readonly handlers: Map<string, (event: unknown, candidate?: unknown) => unknown>;
	readonly windows: Map<unknown, unknown>;
	readonly appListeners: Map<string, () => void>;
}) => {
	const root = await mkdtemp(join(tmpdir(), "serakki-native-session-"));
	const selectedRoot = join(root, "selected");
	const source = join(root, "source");
	await Promise.all([
		mkdir(selectedRoot),
		mkdir(source),
	]);
	const diagnostics = Effect.runSync(createStudioDiagnosticLogFx(join(root, "diagnostics")));
	const trustedRenderer = await Effect.runPromise(
		createTrustedRendererFx({
			rendererUrl: "http://127.0.0.1:32310/",
		}),
	);
	const webContents = Object.assign(new EventEmitter(), {
		id: 17,
		mainFrame: {
			url: "http://127.0.0.1:32310/studio/project-one",
		},
		isDestroyed: () => false,
		session: Object.assign(new EventEmitter(), {
			setPermissionCheckHandler: vi.fn(),
			setPermissionRequestHandler: vi.fn(),
		}),
		setWindowOpenHandler: vi.fn(),
	});
	const window = Object.assign(new EventEmitter(), {
		webContents,
	});
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Headless native window supplies the exact WebContents identity, frame, permission and event surfaces used by the actual trust and binding owners.
	const nativeWindow = window as unknown as BrowserWindow;
	windows.set(webContents, nativeWindow);
	Effect.runSync(trustedRenderer.registerWindowFx(nativeWindow));
	const clients = Effect.runSync(createBackendClientsFx<StudioEventSchema.Type>());
	const binding = Effect.runSync(
		registerBackendClientIpcFx({
			trustedRenderer,
			clients,
			releaseClientFn: async () => {},
		}),
	);
	const executions: string[] = [];
	const repository = createStudioProjectIpcRepository();
	vi.mocked(repository.openProjectFx).mockImplementation(() =>
		Effect.sync(() => {
			executions.push("import");
			return studioProjectIpcProject;
		}),
	);
	vi.mocked(repository.readProjectFx).mockImplementation(() =>
		Effect.sync(() => {
			executions.push("read-project");
			return studioProjectIpcProject;
		}),
	);
	vi.mocked(repository.readProjectRootFx).mockImplementation(() =>
		Effect.sync(() => {
			executions.push("read-source");
			return source;
		}),
	);
	vi.mocked(repository.withProjectBuildPathFx).mockImplementation((_request, useFx) =>
		Effect.suspend(() => {
			executions.push("read-build");
			return useFx(source);
		}),
	);
	Effect.runSync(
		registerStudioProjectIpcFx({
			captureClientFn: binding.captureFn,
			projectBackend: {
				ownership: {
					type: "ready",
					repository,
				},
				diagnostics,
				awaitIdleFx: () => Effect.void,
				sourceTransfers: Effect.runSync(Semaphore.make(1)),
				importResourcesFx: () => Effect.die("Native IPC imports no resource files."),
				notifyProjectChangedFn: () => undefined,
			},
			trustedRenderer,
		}),
	);
	const event = {
		sender: nativeWindow.webContents,
		senderFrame: nativeWindow.webContents.mainFrame,
	};
	const invokeFn = async (channel: string, candidate?: unknown) => {
		const handler = handlers.get(channel);
		if (handler === undefined) throw new Error(`Missing IPC handler ${channel}.`);
		return handler(event, candidate);
	};
	const id = crypto.randomUUID();
	await invokeFn(SerakkiElectronApi.channels.backendClientBind, id);
	await Effect.runPromise(clients.openFx(id, () => Effect.void));
	const client = clients.connectFn(id);
	return {
		id,
		client,
		clients,
		repository,
		executions,
		selectedRoot,
		invokeFn,
		bindFn: (nextId: string) => invokeFn(SerakkiElectronApi.channels.backendClientBind, nextId),
		closeFn: async () => {
			webContents.emit("destroyed");
			window.emit("closed");
			clients.closeFn();
			appListeners.get("will-quit")?.();
			await ElectronMainRuntime.runPromise(diagnostics.closeFx);
			await rm(root, {
				recursive: true,
				force: true,
			});
		},
	};
};
