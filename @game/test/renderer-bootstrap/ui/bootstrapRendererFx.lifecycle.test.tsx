// @vitest-environment jsdom
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { routeTree } from "~/routeTree.gen";
import { LoadingScreen } from "~/primitive/ui/LoadingScreen";
import { resolveRouteViewTransitionTypesFx } from "~/application-shell/fx/resolveRouteViewTransitionTypesFx";
import { Deferred, Effect, Layer, Scope } from "effect";
import { beforeEach, expect, it, vi } from "vitest";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";

const probes = vi.hoisted(() => ({
	launcherFx: vi.fn(),
	graphicsFx: vi.fn(),
	catalogFx: vi.fn(),
}));
// These scenarios use the real router's document retirement; navigation itself is observed.
// The generated route tree and terminal page have separate route integration proofs.
vi.mock("~/routeTree.gen", async () => ({
	routeTree: (await import("~/@routes/__root")).Route,
}));

vi.mock("~/tile-rendering/fx/readGraphicsAvailabilityFx", () => ({
	readGraphicsAvailabilityFx: probes.graphicsFx,
}));
vi.mock("~/game-catalog/fx/bootstrapGameDirectoryCatalogFx", () => ({
	bootstrapGameDirectoryCatalogFx: probes.catalogFx,
}));
vi.mock("~/application-runtime/fx/bootstrapRendererLifecycleFx", () => ({
	bootstrapRendererLifecycleFx: () => Effect.void,
}));
vi.mock("~/application-runtime/fx/bootstrapRendererControlledCloseFx", () => ({
	bootstrapRendererControlledCloseFx: () => Effect.void,
}));
vi.mock("~/window-mode/fx/bootstrapWindowModeSyncFx", () => ({
	bootstrapWindowModeSyncFx: () => Effect.void,
}));
vi.mock("~/launcher/fx/bootstrapLauncherFx", () => ({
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
	probes.graphicsFx.mockReturnValue(Effect.succeed(true));
	probes.catalogFx.mockReturnValue(Effect.void);
	document.body.innerHTML = '<a href="/">Drag</a>';
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			lifecycle: {
				forceCloseFn: vi.fn(),
			},
		},
	});
});

it.each([
	"success",
	"discard-defect",
] as const)("retires the replaced document after held Game retirement %s", async (mode) => {
	const { RendererRuntime } = await import("~/application-runtime/service/RendererRuntime");
	const { bootstrapRendererFx } = await import("~/renderer-bootstrap/fx/bootstrapRendererFx");
	const { createSerakkiRouterFx } = await import("~/application-shell/fx/createSerakkiRouterFx");
	const { GameEngineResourceFx } = await import("~/installed-game/service/GameEngineResourceFx");
	const { createGameEngineResourceServiceFx } = await import(
		"~/installed-game/fx/createGameEngineResourceServiceFx"
	);
	const events: string[] = [];
	const retiring = Deferred.makeUnsafe<void>();
	const started = Deferred.makeUnsafe<void>();
	const publishedFn = vi.fn();
	const reportFailure = vi.spyOn(console, "error").mockImplementation(() => undefined);
	let completeAdmissionFn: (() => void) | undefined;
	let replaceFn: (() => void) | undefined;
	const gameLayer = Layer.effect(
		GameEngineResourceFx,
		createGameEngineResourceServiceFx({
			createResourceFx: () => Effect.die("Bootstrap creates no Game."),
			clearSaveFx: () => Effect.void,
		}).pipe(
			Effect.map((owner) => ({
				...owner,
				retireFx: Effect.sync(() => events.push("retire-intent")).pipe(
					Effect.andThen(Deferred.await(retiring)),
					Effect.andThen(owner.retireFx),
					Effect.andThen(
						mode === "discard-defect"
							? Effect.die(new Error("discard defect"))
							: Effect.void,
					),
				),
			})),
		),
	);
	const connectionLayer = Layer.effect(
		BackendConnection,
		Effect.acquireRelease(
			Effect.succeed({
				baseUrl: "/api",
				fetchFn: fetch,
				readyFx: Effect.void,
				subscribeSessionReplacedFn: (listenerFn: () => void) => {
					replaceFn = listenerFn;
					return () => {
						replaceFn = undefined;
					};
				},
			}),
			() => Effect.sync(() => events.push("host-released")),
		),
	);
	Effect.runSync(RendererRuntime.installFx(Layer.mergeAll(gameLayer, connectionLayer)));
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
			retainAppRoutes: true,
			resolveViewTransitionTypesFx: resolveRouteViewTransitionTypesFx,
		}),
	);
	const navigateFn = vi.spyOn(router, "navigate").mockImplementation(async () => {
		events.push("terminal-route");
	});
	const bootstrap = RendererRuntime.runPromiseExit(
		bootstrapRendererFx(router, window.serakki.lifecycle).pipe(
			Effect.provideService(Scope.Scope, RendererRuntime.scope),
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
			"retire-intent",
			"terminal-route",
		]);
		replaceFn?.();
		completeAdmissionFn?.();
		await bootstrap;
		expect(publishedFn).not.toHaveBeenCalled();
		expect(events).not.toContain("host-released");
		Effect.runSync(Deferred.succeed(retiring, undefined));
		await vi.waitFor(() => expect(events).toContain("host-released"));
		expect(events).toEqual([
			"retire-intent",
			"terminal-route",
			"host-released",
		]);
		if (mode === "discard-defect")
			await vi.waitFor(() => expect(reportFailure).toHaveBeenCalledOnce());
		else expect(reportFailure).not.toHaveBeenCalled();
	} finally {
		completeAdmissionFn?.();
		Effect.runSync(Deferred.succeed(retiring, undefined));
		await RendererRuntime.dispose();
		router.history.destroy();
		reportFailure.mockRestore();
	}
});

it("rejects unsupported graphics before the Game catalog producer starts", async () => {
	const { RendererRuntime } = await import("~/application-runtime/service/RendererRuntime");
	const { bootstrapRendererFx } = await import("~/renderer-bootstrap/fx/bootstrapRendererFx");
	const { createSerakkiRouterFx } = await import("~/application-shell/fx/createSerakkiRouterFx");
	const { RendererGraphicsUnavailableError } = await import(
		"~/application-shell/error/RendererGraphicsUnavailableError"
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			routeTree,
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
			retainAppRoutes: true,
			resolveViewTransitionTypesFx: resolveRouteViewTransitionTypesFx,
		}),
	);
	probes.graphicsFx.mockReturnValue(Effect.succeed(false));
	try {
		await expect(
			Effect.runPromise(
				bootstrapRendererFx(router, {
					onBeforeCloseFn: () => () => {},
					onBeforeCloseReadyFn: () => () => {},
				}).pipe(
					Effect.scoped,
					Effect.provide(TestRendererLayer),
					Effect.provideService(GameLanguagePreferences, {
						readFx: Effect.succeed("en" as const),
						writeFx: () => Effect.void,
					}),
					Effect.provideService(CursorSizePreferences, {
						readFx: Effect.succeed(48),
						writeFx: () => Effect.void,
					}),
					Effect.provideService(BackendConnection, {
						baseUrl: "/api",
						fetchFn: fetch,
						readyFx: Effect.void,
						subscribeSessionReplacedFn: () => () => {},
					}),
				),
			),
		).rejects.toBeInstanceOf(RendererGraphicsUnavailableError);
		expect(probes.catalogFx).not.toHaveBeenCalled();
	} finally {
		router.history.destroy();
	}
});
