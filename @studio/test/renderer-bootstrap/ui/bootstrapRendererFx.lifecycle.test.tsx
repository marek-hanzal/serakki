import { routeTree } from "~studio/routeTree.gen";
// @vitest-environment jsdom
import { IdleBackendEvents } from "~test/support/IdleBackendEvents";
import { LoadingScreen } from "~studio/ui/ui/LoadingScreen";
import { Deferred, Effect, Layer, Scope } from "effect";
import { beforeEach, expect, it, vi } from "vitest";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";

const probes = vi.hoisted(() => ({
	launcherFx: vi.fn(),
}));
// These scenarios use the real router's document retirement; navigation itself is observed.
// The generated route tree and terminal page have separate route integration proofs.
vi.mock("~studio/routeTree.gen", async () => ({
	routeTree: (await import("~studio/@routes/__root")).Route,
}));

vi.mock("~/tile-rendering/fx/readGraphicsAvailabilityFx", () => ({
	readGraphicsAvailabilityFx: () => Effect.succeed(true),
}));
vi.mock("~/game-catalog/fx/bootstrapGameDirectoryCatalogFx", () => ({
	bootstrapGameDirectoryCatalogFx: () => Effect.void,
}));
vi.mock("~/application-runtime/fx/bootstrapRendererLifecycleFx", () => ({
	bootstrapRendererLifecycleFx: () => Effect.void,
}));
vi.mock("~studio/application-runtime/fx/bootstrapRendererControlledCloseFx", () => ({
	bootstrapRendererControlledCloseFx: () => Effect.void,
}));
vi.mock("~/window-mode/fx/bootstrapWindowModeSyncFx", () => ({
	bootstrapWindowModeSyncFx: () => Effect.void,
}));
vi.mock("~studio/launcher/fx/bootstrapLauncherFx", () => ({
	bootstrapLauncherFx: probes.launcherFx,
}));
vi.mock("~/game-language/fx/bootstrapGameLanguageFx", () => ({
	bootstrapGameLanguageFx: () => Effect.void,
}));
vi.mock("~/application-settings/fx/bootstrapCursorSizeFx", () => ({
	bootstrapCursorSizeFx: () => Effect.void,
}));
vi.mock("~/application-settings/fx/bootstrapGraphicsSettingsFx", () => ({
	bootstrapGraphicsSettingsFx: () => Effect.void,
}));

vi.mock("~/application-settings/fx/bootstrapSimpleModeFx", () => ({
	bootstrapSimpleModeFx: () => Effect.void,
}));

beforeEach(() => {
	vi.resetModules();
	probes.launcherFx.mockReset();
	document.body.innerHTML = '<a href="/">Drag</a>';
	Object.defineProperty(window, "serakkiStudio", {
		configurable: true,
		value: {
			lifecycle: {
				forceCloseFn: vi.fn(),
			},
		},
	});
});

it("retires the replaced Studio document after terminal navigation commits", async () => {
	const { RendererRuntime } = await import("~/application-runtime/service/RendererRuntime");
	const { bootstrapRendererFx } = await import(
		"~studio/renderer-bootstrap/fx/bootstrapRendererFx"
	);
	const { createSerakkiRouterFx } = await import(
		"~studio/application-shell/fx/createSerakkiRouterFx"
	);
	const events: string[] = [];
	const navigation = Promise.withResolvers<void>();
	const started = Deferred.makeUnsafe<void>();
	const publishedFn = vi.fn();
	const reportFailure = vi.spyOn(console, "error").mockImplementation(() => undefined);
	let completeAdmissionFn: (() => void) | undefined;
	let replaceFn: (() => void) | undefined;
	const hostLayer = Layer.effect(
		StudioProjectHost,
		Effect.acquireRelease(
			Effect.succeed({
				readServiceStatusFx: Effect.succeed({
					type: "ready" as const,
				}),
			}),
			() => Effect.sync(() => events.push("host-released")),
		),
	);
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.mergeAll(
				hostLayer,
				Layer.succeed(BackendConnection, {
					baseUrl: "/api",
					fetchFn: fetch,
					readyFx: Effect.void,
					localEvents: IdleBackendEvents,
					subscribeSessionReplacedFn: (listenerFn) => {
						replaceFn = listenerFn;
						return () => {
							replaceFn = undefined;
						};
					},
				}),
			),
		),
	);
	probes.launcherFx.mockReturnValue(
		Deferred.succeed(started, undefined).pipe(
			Effect.andThen(
				Effect.promise(
					() =>
						new Promise<void>((resolveFn) => {
							completeAdmissionFn = resolveFn;
						}),
				),
			),
			Effect.andThen(Effect.sync(publishedFn)),
		),
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			routeTree,
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
		}),
	);
	const navigateFn = vi.spyOn(router, "navigate").mockImplementation(() => {
		events.push("terminal-route");
		return navigation.promise;
	});
	const bootstrap = RendererRuntime.runPromiseExit(
		bootstrapRendererFx(router, window.serakkiStudio.lifecycle).pipe(
			Effect.provideService(Scope.Scope, router.options.context.documentScope),
		),
	);
	try {
		await Effect.runPromise(Deferred.await(started));
		replaceFn?.();
		await vi.waitFor(() => expect(navigateFn).toHaveBeenCalledOnce());
		expect(navigateFn).toHaveBeenCalledWith({
			to: "/session-replaced",
			ignoreBlocker: true,
			replace: true,
		});
		expect(events).toEqual([
			"terminal-route",
		]);
		replaceFn?.();
		completeAdmissionFn?.();
		await bootstrap;
		expect(publishedFn).not.toHaveBeenCalled();
		expect(events).not.toContain("host-released");
		navigation.resolve();
		await vi.waitFor(() => expect(events).toContain("host-released"));
		expect(events).toEqual([
			"terminal-route",
			"host-released",
		]);
		expect(reportFailure).not.toHaveBeenCalled();
	} finally {
		completeAdmissionFn?.();
		navigation.resolve();
		await RendererRuntime.dispose();
		router.history.destroy();
		reportFailure.mockRestore();
	}
});
