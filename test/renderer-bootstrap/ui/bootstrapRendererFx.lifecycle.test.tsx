// @vitest-environment jsdom
import { IdleBackendEvents } from "~test/support/IdleBackendEvents";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { Deferred, Effect, Layer, Scope } from "effect";
import { beforeEach, expect, it, vi } from "vitest";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { StudioProjectHost } from "~/project-authoring/service/StudioProjectHost";

const probes = vi.hoisted(() => ({
	launcherFx: vi.fn(),
}));
// These scenarios use the real router's document retirement; navigation itself is observed.
// The generated route tree and terminal page have separate route integration proofs.
vi.mock("~/_route", async () => ({
	routeTree: (await import("~/@routes/__root")).Route,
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
				gameLayer,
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
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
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

it.each([
	"shutdown",
	"failed-admission",
] as const)("retires readiness before host release after %s", async (mode) => {
	const { RendererRuntime } = await import("~/application-runtime/service/RendererRuntime");
	const { bootstrapRendererFx } = await import("~/renderer-bootstrap/fx/bootstrapRendererFx");
	const { createSerakkiRouterFx } = await import("~/application-shell/fx/createSerakkiRouterFx");
	const { StudioServiceStatusAtom } = await import(
		"~/project-authoring/atom/StudioServiceStatusAtom"
	);
	const { RendererAtomRegistry } = await import(
		"~/application-runtime/atom/RendererAtomRegistry"
	);
	const events: string[] = [];
	const started = Deferred.makeUnsafe<void>();
	const completed = Deferred.makeUnsafe<void>();
	const host = {
		readServiceStatusFx: Deferred.succeed(started, undefined).pipe(
			Effect.andThen(Deferred.await(completed)),
			Effect.andThen(Effect.sync(() => events.push("read-completed"))),
			Effect.as({
				type: "ready" as const,
			}),
			Effect.onInterrupt(() => Effect.sync(() => events.push("read-interrupted"))),
		),
	};
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.effect(
				StudioProjectHost,
				Effect.acquireRelease(Effect.succeed(host), () =>
					Effect.sync(() => events.push("host-released")),
				),
			).pipe(
				Layer.provideMerge(
					Layer.succeed(BackendConnection, {
						baseUrl: "/api",
						fetchFn: fetch,
						readyFx: Effect.void,
						localEvents: IdleBackendEvents,
						subscribeSessionReplacedFn: () => () => undefined,
					}),
				),
			),
		),
	);
	probes.launcherFx.mockReturnValue(
		mode === "shutdown"
			? Effect.never
			: Deferred.await(started).pipe(Effect.andThen(Effect.die("Launcher admission failed"))),
	);
	const before = RendererAtomRegistry.get(StudioServiceStatusAtom);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
		}),
	);
	const bootstrap = RendererRuntime.runPromiseExit(
		bootstrapRendererFx(router, window.serakki.lifecycle).pipe(
			Effect.provideService(Scope.Scope, RendererRuntime.scope),
		),
	);
	try {
		await Effect.runPromise(Deferred.await(started));
		if (mode === "failed-admission") {
			await bootstrap;
			expect(events).toEqual([
				"read-interrupted",
			]);
		}
		await RendererRuntime.dispose();
		await bootstrap;
		expect(events).toEqual([
			"read-interrupted",
			"host-released",
		]);
		Effect.runSync(Deferred.succeed(completed, undefined));
		await Promise.resolve();
		expect(events).not.toContain("read-completed");
		expect(RendererAtomRegistry.get(StudioServiceStatusAtom)).toBe(before);
	} finally {
		await RendererRuntime.dispose();
		router.history.destroy();
	}
});
