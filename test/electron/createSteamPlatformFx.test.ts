import { Effect, Exit, Scope } from "effect";
import { EventEmitter } from "node:events";
import type { BrowserWindow } from "electron";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSteamPlatformFx } from "~electron/main/createSteamPlatformFx";

const sdk = vi.hoisted(() => ({
	initFn: vi.fn(() => 0),
	shutdownFn: vi.fn(),
	callbacksFn: vi.fn(),
	dispatchInitFn: vi.fn(),
	pipeFn: vi.fn(() => 1),
	nextFn: vi.fn(() => false),
	freeFn: vi.fn(),
	utilsFn: vi.fn(() => 3n),
	enabledFn: vi.fn(() => true),
	presentFn: vi.fn(() => false),
	openFn: vi.fn(),
	storeFn: vi.fn(),
	webFn: vi.fn(),
	decodeFn: vi.fn(),
	runningFn: vi.fn(() => true),
	userFn: vi.fn(() => 1n),
	friendsFn: vi.fn(() => 2n),
	idFn: vi.fn(() => 76561198000000001n),
	nameFn: vi.fn(() => "Player"),
	unloadFn: vi.fn(),
	loadFn: vi.fn(),
}));

vi.mock("koffi", () => ({
	default: {
		load: sdk.loadFn,
		struct: () => "callback-message",
		sizeof: () => 24,
		decode: sdk.decodeFn,
	},
}));

vi.mock("~electron/main/attachSteamOverlaySurfaceFx", () => ({
	attachSteamOverlaySurfaceFx: () => Effect.void,
}));

const scopes: Scope.Closeable[] = [];
const acquireFn = async (libraryPath: string | undefined = "steam-test") => {
	const scope = Effect.runSync(Scope.make());
	scopes.push(scope);
	const platform = await Effect.runPromise(
		createSteamPlatformFx({
			appId: 5475010,
			libraryPath,
		}).pipe(Scope.provide(scope)),
	);
	return {
		...platform,
		scope,
	};
};

beforeEach(() => {
	vi.resetAllMocks();
	vi.stubEnv("SteamAppId", undefined);
	sdk.initFn.mockReturnValue(0);
	sdk.runningFn.mockReturnValue(true);
	sdk.pipeFn.mockReturnValue(1);
	sdk.nextFn.mockReturnValue(false);
	sdk.utilsFn.mockReturnValue(3n);
	sdk.enabledFn.mockReturnValue(true);
	sdk.presentFn.mockReturnValue(false);
	sdk.userFn.mockReturnValue(1n);
	sdk.friendsFn.mockReturnValue(2n);
	sdk.idFn.mockReturnValue(76561198000000001n);
	sdk.nameFn.mockReturnValue("Player");
	sdk.loadFn.mockImplementation(() => ({
		unload: sdk.unloadFn,
		func: (signature: string) => {
			const symbols = {
				SteamAPI_InitFlat: sdk.initFn,
				SteamAPI_Shutdown: sdk.shutdownFn,
				SteamAPI_ManualDispatch_Init: sdk.dispatchInitFn,
				SteamAPI_GetHSteamPipe: sdk.pipeFn,
				SteamAPI_ManualDispatch_RunFrame: sdk.callbacksFn,
				SteamAPI_ManualDispatch_GetNextCallback: sdk.nextFn,
				SteamAPI_ManualDispatch_FreeLastCallback: sdk.freeFn,
				SteamAPI_SteamUtils_v011: sdk.utilsFn,
				SteamAPI_ISteamUtils_IsOverlayEnabled: sdk.enabledFn,
				SteamAPI_ISteamUtils_BOverlayNeedsPresent: sdk.presentFn,
				SteamAPI_ISteamFriends_ActivateGameOverlay: sdk.openFn,
				SteamAPI_ISteamFriends_ActivateGameOverlayToStore: sdk.storeFn,
				SteamAPI_ISteamFriends_ActivateGameOverlayToWebPage: sdk.webFn,
				SteamAPI_IsSteamRunning: sdk.runningFn,
				SteamAPI_SteamUser_v023: sdk.userFn,
				SteamAPI_SteamFriends_v018: sdk.friendsFn,
				SteamAPI_ISteamUser_GetSteamID: sdk.idFn,
				SteamAPI_ISteamFriends_GetPersonaName: sdk.nameFn,
			};
			const entry = Object.entries(symbols).find(([name]) => signature.includes(`${name}(`));
			if (entry === undefined) throw new Error("Unexpected SDK symbol.");
			return entry[1];
		},
	}));
});

afterEach(async () => {
	for (const scope of scopes.splice(0)) await Effect.runPromise(Scope.close(scope, Exit.void));
});

it("keeps unavailable Steam optional and releases partially acquired native resources", async () => {
	sdk.initFn.mockReturnValue(2);
	const { identity } = await acquireFn();
	expect(await Effect.runPromise(identity.readFx)).toMatchObject({
		type: "unavailable",
		provider: "steam",
		reason: "initialization",
	});
	expect(sdk.shutdownFn).not.toHaveBeenCalled();
	expect(sdk.callbacksFn).not.toHaveBeenCalled();
	expect(sdk.unloadFn).toHaveBeenCalledOnce();
	expect(process.env.SteamAppId).toBeUndefined();
	sdk.loadFn.mockImplementation(() => {
		throw new Error("Missing redistributable");
	});
	expect(await Effect.runPromise((await acquireFn()).identity.readFx)).toMatchObject({
		type: "unavailable",
		reason: "initialization",
	});
});

it("reads exact live identity, stops callbacks before shutdown, and can acquire a fresh SDK scope", async () => {
	const { identity, scope } = await acquireFn();
	expect(await Effect.runPromise(identity.readFx)).toEqual({
		type: "ready",
		provider: "steam",
		user: {
			id: "76561198000000001",
			name: "Player",
		},
	});
	sdk.nameFn.mockReturnValue("Renamed");
	expect(await Effect.runPromise(identity.readFx)).toMatchObject({
		user: {
			name: "Renamed",
		},
	});
	await vi.waitFor(() => expect(sdk.callbacksFn).toHaveBeenCalled());
	await Effect.runPromise(Scope.close(scope, Exit.void));
	const callbacks = sdk.callbacksFn.mock.calls.length;
	await new Promise((resolveFn) => setTimeout(resolveFn, 150));
	expect(sdk.callbacksFn).toHaveBeenCalledTimes(callbacks);
	expect(sdk.shutdownFn).toHaveBeenCalledOnce();
	expect(sdk.unloadFn).toHaveBeenCalledOnce();
	expect(await Effect.runPromise(identity.readFx)).toMatchObject({
		type: "unavailable",
		reason: "closed",
	});
	expect(process.env.SteamAppId).toBeUndefined();
	expect(await Effect.runPromise((await acquireFn()).identity.readFx)).toMatchObject({
		type: "ready",
	});
	expect(sdk.initFn).toHaveBeenCalledTimes(2);
});

it("separates disconnected Steam from a failed identity operation without returning a cached user", async () => {
	const { identity } = await acquireFn();
	sdk.runningFn.mockReturnValue(false);
	expect(await Effect.runPromise(identity.readFx)).toMatchObject({
		type: "unavailable",
		reason: "disconnected",
	});
	expect(sdk.idFn).not.toHaveBeenCalled();
	sdk.runningFn.mockReturnValue(true);
	sdk.nameFn.mockImplementation(() => {
		throw new Error("Identity read failed");
	});
	const result = await Effect.runPromise(Effect.result(identity.readFx));
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "PlatformIdentityError",
		},
	});
});

// The native buffer must be returned to Steam even if payload admission fails;
// retired callbacks/commands must never dereference an unloaded SDK.
it("releases manual-dispatch messages, pauses on real activation, and rejects unavailable or retired overlay commands", async () => {
	const { overlay, attachWindowFx, scope } = await acquireFn();
	await Effect.runPromise(overlay.openFx("store"));
	expect(sdk.storeFn).toHaveBeenCalledWith(2n, 5475010, 0);
	sdk.enabledFn.mockReturnValue(false);
	expect((await Effect.runPromise(Effect.result(overlay.openFx("friends"))))._tag).toBe(
		"Failure",
	);
	expect(sdk.openFn).not.toHaveBeenCalled();
	sdk.enabledFn.mockReturnValue(true);
	const sendFn = vi.fn();
	const window = Object.assign(new EventEmitter(), {
		isDestroyed: () => false,
		webContents: {
			send: sendFn,
		},
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: Native window event and lifecycle delivery fixture without creating Electron.
	}) as unknown as BrowserWindow;
	await Effect.runPromise(attachWindowFx(window));
	sdk.decodeFn
		.mockReturnValueOnce({
			id: 331,
			payload: 1n,
			size: 12,
		})
		.mockReturnValueOnce(1);
	sdk.nextFn.mockReturnValueOnce(true).mockReturnValue(false);
	await vi.waitFor(() =>
		expect(sendFn).toHaveBeenCalledExactlyOnceWith("serakki:lifecycle:system-paused"),
	);
	expect(sdk.freeFn).toHaveBeenCalledOnce();
	sdk.decodeFn.mockReturnValueOnce({
		id: 331,
		payload: null,
		size: 0,
	});
	sdk.nextFn.mockReturnValueOnce(true).mockReturnValue(false);
	await vi.waitFor(() => expect(sdk.freeFn).toHaveBeenCalledTimes(2));
	expect((await Effect.runPromise(Effect.result(overlay.readFx)))._tag).toBe("Failure");
	await Effect.runPromise(Scope.close(scope, Exit.void));
	const calls = sdk.enabledFn.mock.calls.length;
	expect((await Effect.runPromise(overlay.readFx)).type).toBe("unavailable");
	expect((await Effect.runPromise(Effect.result(overlay.openFx("friends"))))._tag).toBe(
		"Failure",
	);
	expect(sdk.enabledFn).toHaveBeenCalledTimes(calls);
	expect(window.listenerCount("closed")).toBe(0);
});
