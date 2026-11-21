// long-file: 416 lines; one createTrustedRendererFx policy: origin pinning, navigation, permissions, directory grants, external links and IPC sender trust run on one fake Electron window harness.
import { shell } from "electron";
import { join, resolve } from "node:path";
import type { BrowserWindow, IpcMainEvent, Session, WebContents, WebFrameMain } from "electron";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createTrustedRendererFx } from "~electron/main/security/createTrustedRendererFx";

vi.mock("electron", () => ({
	shell: {
		openExternal: vi.fn().mockResolvedValue(undefined),
	},
}));

const createWindowHarness = (mainFrameUrl: string) => {
	const listeners = new Map<
		string,
		Set<(event: { url: string; isMainFrame: boolean; preventDefault(): void }) => void>
	>();
	const windowListeners = new Map<string, () => void>();
	const permissionCheckHandlers: Array<unknown> = [];
	const permissionRequestHandlers: Array<unknown> = [];
	const sessionListeners = new Map<string, (...args: unknown[]) => void>();
	let openHandler:
		| ((details: { url: string }) => {
				action: "deny";
		  })
		| undefined;
	const mainFrameState = {
		url: mainFrameUrl,
	};
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Security tests need stable frame identity and URL without a native Electron frame in the test process.
	const mainFrame = mainFrameState as WebFrameMain;
	const session = {
		setPermissionCheckHandler: (handler: unknown) => permissionCheckHandlers.push(handler),
		setPermissionRequestHandler: (handler: unknown) => permissionRequestHandlers.push(handler),
		on: (event: string, listener: (...args: unknown[]) => void) => {
			sessionListeners.set(event, listener);
			return session;
		},
		removeListener: (event: string) => {
			sessionListeners.delete(event);
			return session;
		},
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: The headless session exposes only the permission handlers exercised by this policy.
	} as unknown as Session;
	const webContents = {
		id: 17,
		isDestroyed: () => false,
		mainFrame,
		session,
		setWindowOpenHandler: (
			handler: (details: { url: string }) => {
				action: "deny";
			},
		) => {
			openHandler = handler;
		},
		on: (
			event: string,
			listener: (event: {
				url: string;
				isMainFrame: boolean;
				preventDefault(): void;
			}) => void,
		) => {
			const current = listeners.get(event) ?? new Set();
			current.add(listener);
			listeners.set(event, current);
			return webContents;
		},
		removeListener: (
			event: string,
			listener: (event: {
				url: string;
				isMainFrame: boolean;
				preventDefault(): void;
			}) => void,
		) => {
			listeners.get(event)?.delete(listener);
			return webContents;
		},
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: Native WebContents cannot be constructed headlessly; this event source implements the security policy's observed surface.
	} as unknown as WebContents;
	const window = {
		webContents,
		once: (event: string, listener: () => void) => {
			windowListeners.set(event, listener);
			return window;
		},
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: The policy only registers webContents and a closed listener on this headless window.
	} as unknown as BrowserWindow;
	const emitNavigation = (eventName: string, url: string, isMainFrame: boolean) => {
		const preventDefault = vi.fn();
		const event = {
			url,
			isMainFrame,
			preventDefault,
		};
		for (const listener of listeners.get(eventName) ?? []) {
			listener(event);
		}
		return preventDefault;
	};

	return {
		emitNavigation,
		mainFrame,
		setMainFrameUrl: (url: string) => {
			mainFrameState.url = url;
		},
		openHandler: () => openHandler,
		permissionCheckHandlers,
		permissionRequestHandlers,
		sessionListeners,
		webContents,
		window,
		close: () => windowListeners.get("closed")?.(),
	};
};

const createIpcEvent = (webContents: WebContents, senderFrame: WebFrameMain | null): IpcMainEvent =>
	({
		sender: webContents,
		senderFrame,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: The policy consumes only sender and senderFrame from this synthetic IPC event.
	}) as IpcMainEvent;

describe("trusted Electron renderer policy", () => {
	it("pins the packaged app to its local Start origin", async () => {
		const policy = await Effect.runPromise(
			createTrustedRendererFx({
				rendererUrl: "http://127.0.0.1:32310/",
			}),
		);
		expect(policy.isTrustedUrlFn("http://127.0.0.1:32310/studio/serakki")).toBe(true);
		expect(policy.isTrustedUrlFn("http://localhost:32310/")).toBe(false);
		expect(policy.isTrustedUrlFn("http://127.0.0.1:32311/")).toBe(false);
		expect(policy.isTrustedUrlFn("serakki://app/")).toBe(false);
	});

	it("rejects non-HTTP and credential-bearing renderer origins", async () => {
		for (const rendererUrl of [
			"serakki://app/",
			"file:///tmp/index.html",
			"data:text/html,Serakki",
			"https://user:pass@example.com/",
			"invalid",
		]) {
			await expect(
				Effect.runPromise(
					createTrustedRendererFx({
						rendererUrl,
					}),
				),
			).rejects.toThrow("configure the trusted Serakki renderer origin");
		}
	});

	it("blocks untrusted navigation and permissions while confining directory access to trusted picker grants", async () => {
		const policy = await Effect.runPromise(
			createTrustedRendererFx({
				rendererUrl: "http://127.0.0.1:32310/",
			}),
		);
		const harness = createWindowHarness("http://127.0.0.1:32310/");
		Effect.runSync(policy.registerWindowFx(harness.window));

		expect(
			harness.emitNavigation("will-navigate", "http://127.0.0.1:32310/game/serakki", true),
		).not.toHaveBeenCalled();
		expect(
			harness.emitNavigation("will-navigate", "https://example.com/", true),
		).toHaveBeenCalledOnce();
		expect(
			harness.emitNavigation("will-redirect", "file:///tmp/index.html", true),
		).toHaveBeenCalledOnce();
		expect(
			harness.emitNavigation("will-frame-navigate", "http://127.0.0.1:32310/", false),
		).toHaveBeenCalledOnce();
		expect(
			harness.emitNavigation("will-attach-webview", "http://127.0.0.1:32310/", false),
		).toHaveBeenCalledOnce();
		expect(
			harness.openHandler()?.({
				url: "file:///tmp/index.html",
			}),
		).toEqual({
			action: "deny",
		});

		const permissionCheck = harness.permissionCheckHandlers[0];
		if (typeof permissionCheck !== "function")
			throw new Error("Missing permission check handler.");
		expect(Reflect.apply(permissionCheck, undefined, [])).toBe(false);
		const permissionCallback = vi.fn();
		const permissionRequest = harness.permissionRequestHandlers[0];
		if (typeof permissionRequest !== "function")
			throw new Error("Missing permission request handler.");
		Reflect.apply(permissionRequest, undefined, [
			harness.webContents,
			"media",
			permissionCallback,
		]);
		expect(permissionCallback).toHaveBeenCalledWith(false);

		const root = resolve("selected-export");
		const requestDetails = {
			isMainFrame: true,
			requestingUrl: "http://127.0.0.1:32310/studio/project",
			filePath: root,
			isDirectory: true,
			fileAccessType: "readable",
		};
		const checkDirectoryFn = (filePath: string, fileAccessType = "readable") =>
			Reflect.apply(permissionCheck, undefined, [
				null,
				"fileSystem",
				"http://127.0.0.1:32310",
				{
					isMainFrame: false,
					filePath,
					fileAccessType,
				},
			]);
		const requestDirectoryFn = (contents: unknown, details: unknown) => {
			permissionCallback.mockClear();
			Reflect.apply(permissionRequest, undefined, [
				contents,
				"fileSystem",
				permissionCallback,
				details,
			]);
			return permissionCallback.mock.calls[0]?.[0];
		};
		// Native fileSystem checks omit document identity. They cannot grant a root
		// until the exact trusted main frame has selected it in a permission request.
		expect(checkDirectoryFn(root)).toBe(false);
		expect(
			requestDirectoryFn(
				{
					...harness.webContents,
				},
				requestDetails,
			),
		).toBe(false);
		expect(
			requestDirectoryFn(harness.webContents, {
				...requestDetails,
				isMainFrame: false,
			}),
		).toBe(false);
		expect(
			requestDirectoryFn(harness.webContents, {
				...requestDetails,
				requestingUrl: "https://example.com/",
			}),
		).toBe(false);
		expect(requestDirectoryFn(harness.webContents, requestDetails)).toBe(true);
		expect(checkDirectoryFn(root)).toBe(true);
		expect(checkDirectoryFn(join(root, "pack", "pack.json"))).toBe(true);
		expect(checkDirectoryFn(`${root}-sibling`)).toBe(false);
		expect(checkDirectoryFn(join(root, "..", "outside.json"))).toBe(false);
		expect(checkDirectoryFn(root, "writable")).toBe(false);
		expect(
			requestDirectoryFn(harness.webContents, {
				...requestDetails,
				fileAccessType: "writable",
			}),
		).toBe(true);
		expect(checkDirectoryFn(join(root, "pack.json"), "writable")).toBe(true);
		expect(
			Reflect.apply(permissionCheck, undefined, [
				null,
				"fileSystem",
				"https://example.com",
				{
					filePath: root,
					fileAccessType: "writable",
				},
			]),
		).toBe(false);
		expect(
			Reflect.apply(permissionCheck, undefined, [
				{
					...harness.webContents,
				},
				"fileSystem",
				"http://127.0.0.1:32310",
				{
					filePath: root,
					fileAccessType: "writable",
				},
			]),
		).toBe(false);
		harness.setMainFrameUrl("https://example.com/");
		expect(checkDirectoryFn(root)).toBe(false);
		harness.setMainFrameUrl("http://127.0.0.1:32310/");

		const restrictedFn = harness.sessionListeners.get("file-system-access-restricted");
		const restrictedCallback = vi.fn();
		const restrictedDetails = {
			origin: "http://127.0.0.1:32310",
			frame: harness.mainFrame,
			webContents: harness.webContents,
		};
		restrictedFn?.({}, restrictedDetails, restrictedCallback);
		expect(restrictedCallback).toHaveBeenLastCalledWith("tryAgain");
		restrictedFn?.(
			{},
			{
				...restrictedDetails,
				frame: null,
			},
			restrictedCallback,
		);
		expect(restrictedCallback).toHaveBeenLastCalledWith("deny");

		harness.emitNavigation("did-navigate", "http://127.0.0.1:32310/", true);
		expect(checkDirectoryFn(root)).toBe(false);
		expect(requestDirectoryFn(harness.webContents, requestDetails)).toBe(true);
		harness.close();
		expect(checkDirectoryFn(root)).toBe(false);
		expect(harness.sessionListeners.has("file-system-access-restricted")).toBe(false);
	});

	it("opens web links in the system browser without admitting Electron popups or unsafe URLs", async () => {
		vi.mocked(shell.openExternal).mockClear();
		const policy = await Effect.runPromise(
			createTrustedRendererFx({
				rendererUrl: "http://127.0.0.1:32310/",
			}),
		);
		const harness = createWindowHarness("http://127.0.0.1:32310/");
		Effect.runSync(policy.registerWindowFx(harness.window));
		const open = harness.openHandler()!;
		expect(
			open({
				url: "https://example.com/",
			}),
		).toEqual({
			action: "deny",
		});
		expect(shell.openExternal).toHaveBeenCalledExactlyOnceWith("https://example.com/");
		for (const url of [
			"file:///tmp/app",
			"javascript:alert(1)",
			"custom://app",
			"https://user:pass@example.com",
			"http://127.0.0.1:32310/",
			"invalid",
		]) {
			expect(
				open({
					url,
				}),
			).toEqual({
				action: "deny",
			});
		}
		harness.setMainFrameUrl("https://untrusted.example/");
		open({
			url: "https://example.com/",
		});
		expect(shell.openExternal).toHaveBeenCalledTimes(1);
	});

	it("accepts only a registered trusted main frame as an IPC sender", async () => {
		const policy = await Effect.runPromise(
			createTrustedRendererFx({
				rendererUrl: "http://127.0.0.1:32310/",
			}),
		);
		const harness = createWindowHarness("http://127.0.0.1:32310/game/serakki");
		Effect.runSync(policy.registerWindowFx(harness.window));

		expect(
			policy.isTrustedIpcSenderFn(createIpcEvent(harness.webContents, harness.mainFrame)),
		).toBe(true);
		expect(
			policy.isTrustedIpcSenderFn(
				createIpcEvent(harness.webContents, {
					url: "http://127.0.0.1:32310/",
					// biome-ignore lint/nursery/noUnsafeTypeAssertion: A distinct frame identity is required to verify forged-frame rejection in this headless Electron test.
				} as WebFrameMain),
			),
		).toBe(false);
		Reflect.set(harness.webContents, "id", 99);
		expect(
			policy.isTrustedIpcSenderFn(createIpcEvent(harness.webContents, harness.mainFrame)),
		).toBe(false);
		Reflect.set(harness.webContents, "id", 17);

		harness.setMainFrameUrl("https://example.com/");
		expect(
			policy.isTrustedIpcSenderFn(createIpcEvent(harness.webContents, harness.mainFrame)),
		).toBe(false);
	});

	it("removes destroyed windows from the trusted sender registry", async () => {
		const policy = await Effect.runPromise(
			createTrustedRendererFx({
				rendererUrl: "http://127.0.0.1:32310/",
			}),
		);
		const harness = createWindowHarness("http://127.0.0.1:32310/");
		Effect.runSync(policy.registerWindowFx(harness.window));
		const event = createIpcEvent(harness.webContents, harness.mainFrame);
		expect(policy.isTrustedIpcSenderFn(event)).toBe(true);

		harness.close();
		expect(policy.isTrustedIpcSenderFn(event)).toBe(false);
		expect(harness.permissionCheckHandlers.at(-1)).toBeNull();
		expect(harness.permissionRequestHandlers.at(-1)).toBeNull();
	});
});
