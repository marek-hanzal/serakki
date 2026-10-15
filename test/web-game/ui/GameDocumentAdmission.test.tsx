// @vitest-environment jsdom
import { Deferred, Effect } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const probes = vi.hoisted(() => ({
	admitFx: vi.fn(),
	importHostFn: vi.fn(),
	importBarrierFn: vi.fn<() => Promise<void>>(),
	acquireHostFx: vi.fn(),
	releaseHostFn: vi.fn(),
	hydrateFn: vi.fn(),
	unmountFn: vi.fn(),
}));

vi.mock("~/authentication/fx/createBrowserAuthFx", () => ({
	createBrowserAuthFx: probes.admitFx,
}));
vi.mock("@tanstack/react-start/client", () => ({
	StartClient: () => null,
}));
vi.mock("react-dom/client", () => ({
	hydrateRoot: (...args: unknown[]) => {
		probes.hydrateFn(...args);
		return {
			unmount: probes.unmountFn,
		};
	},
}));

vi.mock("../../../web/game/src/game-entry/ui/HostedGameDocumentProviders", () => ({
	HostedGameDocumentProviders: () => null,
}));

beforeEach(() => {
	probes.importBarrierFn.mockResolvedValue(undefined);
	probes.acquireHostFx.mockReturnValue(undefined);
	vi.doMock("../../../web/game/src/game-entry/fx/acquireHostedGameDocumentFx", async () => {
		probes.importHostFn();
		await probes.importBarrierFn();
		return {
			acquireHostedGameDocumentFx: () =>
				probes.acquireHostFx() ??
				Effect.acquireRelease(Effect.void, () => Effect.sync(probes.releaseHostFn)),
		};
	});
});

afterEach(async () => {
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
	await Promise.resolve();
});

it("never creates another Start root when document teardown fails after hydration", async () => {
	vi.resetModules();
	vi.stubEnv("VITE_SERAKKI_API_URL", "https://api.test/api");
	vi.stubEnv("VITE_SERAKKI_MY_URL", "https://my.test/");
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	probes.admitFx.mockReturnValue(
		Effect.succeed({
			fetchFn: fetch,
		}),
	);
	probes.acquireHostFx.mockReturnValue(
		Effect.acquireRelease(Effect.void, () =>
			Effect.sync(probes.releaseHostFn).pipe(
				Effect.andThen(Effect.die(new Error("cleanup defect"))),
			),
		),
	);
	await import("../../../web/game/src/client");
	await vi.waitFor(() => expect(probes.hydrateFn).toHaveBeenCalledTimes(1));
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
	await vi.waitFor(() => expect(probes.releaseHostFn).toHaveBeenCalledTimes(1));
	await new Promise<void>((resolveFn) => setTimeout(resolveFn, 0));
	expect(probes.unmountFn).toHaveBeenCalledTimes(1);
	expect(probes.hydrateFn).toHaveBeenCalledTimes(1);
});

it("discards a pending real host import without hydrating after its late completion", async () => {
	vi.resetModules();
	vi.stubEnv("VITE_SERAKKI_API_URL", "https://api.test/api");
	vi.stubEnv("VITE_SERAKKI_MY_URL", "https://my.test/");
	let completeImportFn: (() => void) | undefined;
	probes.importBarrierFn.mockReturnValue(
		new Promise<void>((resolveFn) => {
			completeImportFn = resolveFn;
		}),
	);
	probes.admitFx.mockReturnValue(
		Effect.succeed({
			fetchFn: fetch,
		}),
	);
	await import("../../../web/game/src/client");
	await vi.waitFor(() => expect(probes.importHostFn).toHaveBeenCalledTimes(1));
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
	await Promise.resolve();
	completeImportFn?.();
	await new Promise<void>((resolveFn) => setTimeout(resolveFn, 0));
	expect(probes.acquireHostFx).not.toHaveBeenCalled();
	expect(probes.hydrateFn).not.toHaveBeenCalled();
});

it.each([
	"failure",
	"defect",
] as const)(
	"settles partially acquired host ownership before hydrating the same Start failure tree after %s",
	async (kind) => {
		vi.resetModules();
		vi.stubEnv("VITE_SERAKKI_API_URL", "https://api.test/api");
		vi.stubEnv("VITE_SERAKKI_MY_URL", "https://my.test/");
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		probes.admitFx.mockReturnValue(
			Effect.succeed({
				fetchFn: fetch,
			}),
		);
		probes.acquireHostFx.mockReturnValue(
			Effect.acquireRelease(Effect.void, () => Effect.sync(probes.releaseHostFn)).pipe(
				Effect.andThen(
					kind === "failure"
						? Effect.fail(new Error("host failed"))
						: Effect.die(new Error("host defect")),
				),
			),
		);
		await import("../../../web/game/src/client");
		await vi.waitFor(() => expect(probes.hydrateFn).toHaveBeenCalledTimes(1));
		expect(probes.releaseHostFn).toHaveBeenCalledTimes(1);
		expect(probes.releaseHostFn.mock.invocationCallOrder[0]).toBeLessThan(
			probes.hydrateFn.mock.invocationCallOrder[0] ?? 0,
		);
		window.dispatchEvent(
			new PageTransitionEvent("pagehide", {
				persisted: false,
			}),
		);
		await vi.waitFor(() => expect(probes.unmountFn).toHaveBeenCalledTimes(1));
	},
);

it("admits auth before the real dynamic host import and preserves the one hydrated tree through bfcache", async () => {
	vi.resetModules();
	vi.stubEnv("VITE_SERAKKI_API_URL", "https://api.test/api");
	vi.stubEnv("VITE_SERAKKI_MY_URL", "https://my.test/");
	const admitted = Effect.runSync(Deferred.make<void>());
	probes.admitFx.mockReturnValue(
		Deferred.await(admitted).pipe(
			Effect.as({
				fetchFn: fetch,
			}),
		),
	);
	await import("../../../web/game/src/client");
	expect(probes.importHostFn).not.toHaveBeenCalled();
	expect(probes.hydrateFn).not.toHaveBeenCalled();
	Effect.runSync(Deferred.succeed(admitted, undefined));
	await vi.waitFor(() => expect(probes.hydrateFn).toHaveBeenCalledTimes(1));
	expect(probes.importHostFn).toHaveBeenCalledTimes(1);
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: true,
		}),
	);
	expect(probes.unmountFn).not.toHaveBeenCalled();
	expect(probes.releaseHostFn).not.toHaveBeenCalled();
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
	await vi.waitFor(() => expect(probes.releaseHostFn).toHaveBeenCalledTimes(1));
	expect(probes.unmountFn).toHaveBeenCalledTimes(1);
});

it("never imports a product host after pending auth is discarded or rejected", async () => {
	vi.resetModules();
	vi.stubEnv("VITE_SERAKKI_API_URL", "https://api.test/api");
	vi.stubEnv("VITE_SERAKKI_MY_URL", "https://my.test/");
	const admitted = Effect.runSync(Deferred.make<void>());
	probes.admitFx.mockReturnValue(
		Deferred.await(admitted).pipe(
			Effect.as({
				fetchFn: fetch,
			}),
		),
	);
	await import("../../../web/game/src/client");
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
	await Promise.resolve();
	Effect.runSync(Deferred.succeed(admitted, undefined));
	await Promise.resolve();
	expect(probes.importHostFn).not.toHaveBeenCalled();
	expect(probes.hydrateFn).not.toHaveBeenCalled();
	vi.resetModules();
	const { HostedAuthError } = await import("~/authentication/error/HostedAuthError");
	probes.admitFx.mockReturnValue(
		Effect.fail(
			new HostedAuthError({
				reason: "session",
			}),
		),
	);
	await import("../../../web/game/src/client");
	await Promise.resolve();
	expect(probes.importHostFn).not.toHaveBeenCalled();
	expect(probes.hydrateFn).not.toHaveBeenCalled();
});
