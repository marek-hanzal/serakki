import { Effect, Exit, Scope } from "effect";
import { EventEmitter } from "node:events";
import type { BrowserWindow } from "electron";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSteamPlatformFx } from "~electron/main/createSteamPlatformFx";

const sdk = vi.hoisted(() => ({
	loadFn: vi.fn(),
	initFn: vi.fn(),
	shutdownFn: vi.fn(),
	closeFn: vi.fn(),
	identityFn:
		vi.fn<
			() =>
				| {
						id: bigint;
						name: string;
				  }
				| undefined
		>(),
	enabledFn: vi.fn(() => true),
	presentFn: vi.fn(() => false),
	activateFn: vi.fn(),
	dispatchFn: vi.fn<(onActivationFn: (active: boolean) => void) => void>(),
}));

vi.mock("~electron/main/loadSteamNativeFx", () => ({
	loadSteamNativeFx: () =>
		Effect.try(() => {
			sdk.loadFn();
			return sdk;
		}),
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
	sdk.identityFn.mockReturnValue({
		id: 76561198000000001n,
		name: "Player",
	});
	sdk.enabledFn.mockReturnValue(true);
	sdk.presentFn.mockReturnValue(false);
});

afterEach(async () => {
	for (const scope of scopes.splice(0)) await Effect.runPromise(Scope.close(scope, Exit.void));
});

it("keeps unavailable Steam optional and releases partially acquired native resources", async () => {
	sdk.initFn.mockImplementation(() => {
		throw new Error("Steam init failed");
	});
	const { identity } = await acquireFn();
	expect(await Effect.runPromise(identity.readFx)).toMatchObject({
		type: "unavailable",
		provider: "steam",
		reason: "initialization",
	});
	expect(sdk.shutdownFn).not.toHaveBeenCalled();
	expect(sdk.dispatchFn).not.toHaveBeenCalled();
	expect(sdk.closeFn).toHaveBeenCalledOnce();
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
	sdk.identityFn.mockReturnValue({
		id: 76561198000000001n,
		name: "Renamed",
	});
	expect(await Effect.runPromise(identity.readFx)).toMatchObject({
		user: {
			name: "Renamed",
		},
	});
	await vi.waitFor(() => expect(sdk.dispatchFn).toHaveBeenCalled());
	await Effect.runPromise(Scope.close(scope, Exit.void));
	const callbacks = sdk.dispatchFn.mock.calls.length;
	await new Promise((resolveFn) => setTimeout(resolveFn, 150));
	expect(sdk.dispatchFn).toHaveBeenCalledTimes(callbacks);
	expect(sdk.shutdownFn).toHaveBeenCalledOnce();
	expect(sdk.closeFn).toHaveBeenCalledOnce();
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
	sdk.identityFn.mockReturnValue(undefined);
	expect(await Effect.runPromise(identity.readFx)).toMatchObject({
		type: "unavailable",
		reason: "disconnected",
	});
	sdk.identityFn.mockImplementation(() => {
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

it("pauses on activation, settles dispatch failures, and rejects unavailable or retired overlay commands", async () => {
	const { overlay, attachWindowFx, scope } = await acquireFn();
	await Effect.runPromise(overlay.openFx("store"));
	sdk.activateFn.mockClear();
	sdk.enabledFn.mockReturnValue(false);
	expect((await Effect.runPromise(Effect.result(overlay.openFx("friends"))))._tag).toBe(
		"Failure",
	);
	expect(sdk.activateFn).not.toHaveBeenCalled();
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
	sdk.dispatchFn.mockImplementationOnce((onActivationFn) => onActivationFn(true));
	await vi.waitFor(() =>
		expect(sendFn).toHaveBeenCalledExactlyOnceWith("serakki:lifecycle:system-paused"),
	);
	sdk.dispatchFn.mockImplementationOnce(() => {
		throw new Error("Invalid Steam callback");
	});
	await vi.waitFor(async () =>
		expect((await Effect.runPromise(Effect.result(overlay.readFx)))._tag).toBe("Failure"),
	);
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
