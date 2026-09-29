import { shell } from "electron";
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
				isPackaged: true,
				packagedRendererUrl: "http://127.0.0.1:32310/",
			}),
		);
		expect(policy.isTrustedUrlFn("http://127.0.0.1:32310/editor/serakki")).toBe(true);
		expect(policy.isTrustedUrlFn("http://localhost:32310/")).toBe(false);
		expect(policy.isTrustedUrlFn("http://127.0.0.1:32311/")).toBe(false);
		expect(policy.isTrustedUrlFn("serakki://app/")).toBe(false);
	});

	it("allows only the packaged Serakki origin in production", async () => {
		const policy = await Effect.runPromise(
			createTrustedRendererFx({
				isPackaged: true,
				developmentRendererUrl: "https://example.com/",
			}),
		);

		expect(policy.isTrustedUrlFn("serakki://app/")).toBe(true);
		expect(policy.isTrustedUrlFn("serakki://app/game/serakki?x=1#tile")).toBe(true);
		expect(policy.isTrustedUrlFn("serakki://other/")).toBe(false);
		expect(policy.isTrustedUrlFn("https://example.com/")).toBe(false);
		expect(policy.isTrustedUrlFn("file:///tmp/index.html")).toBe(false);
		expect(policy.isTrustedUrlFn("data:text/html,Serakki")).toBe(false);
		expect(policy.isTrustedUrlFn("serakki://user@app/")).toBe(false);
	});

	it("allows only the exact configured development origin", async () => {
		const policy = await Effect.runPromise(
			createTrustedRendererFx({
				isPackaged: false,
				developmentRendererUrl: "http://127.0.0.1:4040/",
			}),
		);

		expect(policy.isTrustedUrlFn("http://127.0.0.1:4040/game/serakki")).toBe(true);
		expect(policy.isTrustedUrlFn("http://127.0.0.1:4041/")).toBe(false);
		expect(policy.isTrustedUrlFn("http://localhost:4040/")).toBe(false);
		expect(policy.isTrustedUrlFn("https://127.0.0.1:4040/")).toBe(false);
		expect(policy.isTrustedUrlFn("serakki://app/")).toBe(false);
	});

	it("pins prototype renderer IPC to the configured Start origin", async () => {
		const policy = await Effect.runPromise(
			createTrustedRendererFx({
				isPackaged: false,
				developmentRendererUrl: "http://127.0.0.1:32310/",
				expectedDevelopmentOrigin: "http://127.0.0.1:32310",
			}),
		);
		expect(policy.isTrustedUrlFn("http://127.0.0.1:32310/editor/serakki")).toBe(true);
		expect(policy.isTrustedUrlFn("http://127.0.0.1:4040/")).toBe(false);
		expect(policy.isTrustedUrlFn("http://localhost:32310/")).toBe(false);
		await expect(
			Effect.runPromise(
				createTrustedRendererFx({
					isPackaged: false,
					developmentRendererUrl: "http://127.0.0.1:4040/",
					expectedDevelopmentOrigin: "http://127.0.0.1:32310",
				}),
			),
		).rejects.toThrow("configure the trusted Serakki renderer origin");
	});

	it("rejects development URLs outside the exact configured loopback origin", async () => {
		for (const developmentRendererUrl of [
			"http://localhost:4040/",
			"http://127.0.0.1:4041/",
			"http://192.168.1.50:4040/",
			"http://127.0.0.1:4040/game",
		]) {
			await expect(
				Effect.runPromise(
					createTrustedRendererFx({
						isPackaged: false,
						developmentRendererUrl,
					}),
				),
			).rejects.toThrow("configure the trusted Serakki renderer origin");
		}
	});

	it("blocks external navigation, redirects, subframes, webviews, and permissions", async () => {
		const policy = await Effect.runPromise(
			createTrustedRendererFx({
				isPackaged: true,
			}),
		);
		const harness = createWindowHarness("serakki://app/");
		Effect.runSync(policy.registerWindowFx(harness.window));

		expect(
			harness.emitNavigation("will-navigate", "serakki://app/game/serakki", true),
		).not.toHaveBeenCalled();
		expect(
			harness.emitNavigation("will-navigate", "https://example.com/", true),
		).toHaveBeenCalledOnce();
		expect(
			harness.emitNavigation("will-redirect", "file:///tmp/index.html", true),
		).toHaveBeenCalledOnce();
		expect(
			harness.emitNavigation("will-frame-navigate", "serakki://app/", false),
		).toHaveBeenCalledOnce();
		expect(
			harness.emitNavigation("will-attach-webview", "serakki://app/", false),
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
	});

	it("opens web links in the system browser without admitting Electron popups or unsafe URLs", async () => {
		vi.mocked(shell.openExternal).mockClear();
		const policy = await Effect.runPromise(
			createTrustedRendererFx({
				isPackaged: true,
			}),
		);
		const harness = createWindowHarness("serakki://app/");
		Effect.runSync(policy.registerWindowFx(harness.window));
		const open = harness.openHandler()!;
		expect(
			open({
				url: "https://ngrok.com/",
			}),
		).toEqual({
			action: "deny",
		});
		expect(shell.openExternal).toHaveBeenCalledExactlyOnceWith("https://ngrok.com/");
		for (const url of [
			"file:///tmp/app",
			"javascript:alert(1)",
			"custom://app",
			"https://user:pass@example.com",
			"serakki://app/",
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
			url: "https://ngrok.com/",
		});
		expect(shell.openExternal).toHaveBeenCalledTimes(1);
	});

	it("accepts only a registered trusted main frame as an IPC sender", async () => {
		const policy = await Effect.runPromise(
			createTrustedRendererFx({
				isPackaged: true,
			}),
		);
		const harness = createWindowHarness("serakki://app/game/serakki");
		Effect.runSync(policy.registerWindowFx(harness.window));

		expect(
			policy.isTrustedIpcSenderFn(createIpcEvent(harness.webContents, harness.mainFrame)),
		).toBe(true);
		expect(
			policy.isTrustedIpcSenderFn(
				createIpcEvent(harness.webContents, {
					url: "serakki://app/",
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
				isPackaged: true,
			}),
		);
		const harness = createWindowHarness("serakki://app/");
		Effect.runSync(policy.registerWindowFx(harness.window));
		const event = createIpcEvent(harness.webContents, harness.mainFrame);
		expect(policy.isTrustedIpcSenderFn(event)).toBe(true);

		harness.close();
		expect(policy.isTrustedIpcSenderFn(event)).toBe(false);
		expect(harness.permissionCheckHandlers.at(-1)).toBeNull();
		expect(harness.permissionRequestHandlers.at(-1)).toBeNull();
	});
});
