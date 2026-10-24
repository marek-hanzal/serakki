import { Effect, Exit, Scope } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSteamPlatformIdentityFx } from "~electron/main/createSteamPlatformIdentityFx";

const sdk = vi.hoisted(() => ({
	initFn: vi.fn(() => 0),
	shutdownFn: vi.fn(),
	callbacksFn: vi.fn(),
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
	},
}));

const scopes: Scope.Closeable[] = [];
const acquireFn = async (libraryPath: string | undefined = "steam-test") => {
	const scope = Effect.runSync(Scope.make());
	scopes.push(scope);
	const identity = await Effect.runPromise(
		createSteamPlatformIdentityFx({
			appId: 5475010,
			libraryPath,
		}).pipe(Scope.provide(scope)),
	);
	return {
		identity,
		scope,
	};
};

beforeEach(() => {
	vi.resetAllMocks();
	vi.stubEnv("SteamAppId", undefined);
	sdk.initFn.mockReturnValue(0);
	sdk.runningFn.mockReturnValue(true);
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
				SteamAPI_RunCallbacks: sdk.callbacksFn,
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
