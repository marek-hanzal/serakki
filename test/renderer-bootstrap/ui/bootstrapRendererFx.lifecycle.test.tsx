// @vitest-environment jsdom

import { Deferred, Effect, Layer, Scope } from "effect";
import { RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";

const mocks = vi.hoisted(() => ({
	launcherFx: vi.fn(),
	renderFn: vi.fn(),
}));
vi.mock("react-dom/client", () => ({
	createRoot: () => ({
		render: mocks.renderFn,
	}),
}));
vi.mock("~/translation/fx/bootstrapTranslationFx", () => ({
	bootstrapTranslationFx: () =>
		Effect.succeed({
			locale: "en",
			translator: {},
		}),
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
vi.mock("~/window-mode/fx/bootstrapWindowModeSyncFx", () => ({
	bootstrapWindowModeSyncFx: () => Effect.void,
}));
vi.mock("~/launcher/fx/bootstrapLauncherFx", () => ({
	bootstrapLauncherFx: mocks.launcherFx,
}));

beforeEach(() => {
	vi.resetModules();
	mocks.renderFn.mockReset();
	window.history.replaceState(null, "", "/");
	document.body.innerHTML = '<div id="root"><a href="/">Drag</a></div>';
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			localization: {},
			lifecycle: {
				forceCloseFn: vi.fn(),
			},
		},
	});
});

it("shows the terminal route before held retirement finishes and rejects late bootstrap publication", async () => {
	const { RendererRuntime } = await import("~/application-runtime/service/RendererRuntime");
	const { bootstrapRendererFx } = await import("~/renderer-bootstrap/ui/bootstrapRendererFx");
	const { createSerakkiRouterFx } = await import("~/createSerakkiRouterFx");
	const { createRoot } =
		await vi.importActual<typeof import("react-dom/client")>("react-dom/client");
	const { SessionReplacedView } = await import("~/application-shell/ui/SessionReplacedView");
	const { GameEngineResourceFx } = await import("~/installed-game/service/GameEngineResourceFx");
	const { createGameEngineResourceServiceFx } = await import(
		"~/installed-game/fx/createGameEngineResourceServiceFx"
	);
	const events: string[] = [];
	Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
	const rootElement = document.getElementById("root");
	if (rootElement === null) throw new Error("Missing renderer root.");
	const root = createRoot(rootElement);
	window.history.replaceState(null, "", "/session-replaced?stale=1#retired");
	const retiring = Effect.runSync(Deferred.make<void>());
	const started = Effect.runSync(Deferred.make<void>());
	let releaseAdmissionFn: (() => void) | undefined;
	const lateAdmission = new Promise<void>((resolve) => {
		releaseAdmissionFn = resolve;
	});
	let replaceFn: (() => void) | undefined;
	const connection = {
		baseUrl: "http://localhost/api",
		clientId: "browser",
		fetchFn: fetch,
		readyFx: Effect.void,
		subscribeSessionReplacedFn: (listenerFn: () => void) => {
			replaceFn = listenerFn;
			return () => {
				replaceFn = undefined;
			};
		},
	};
	const gameLayer = Layer.effect(
		GameEngineResourceFx,
		createGameEngineResourceServiceFx({
			createResourceFx: () =>
				Effect.die("No Game acquisition belongs to this bootstrap proof."),
			clearSaveFx: () => Effect.void,
		}).pipe(
			Effect.map((owner) => ({
				...owner,
				retireFx: Effect.sync(() => {
					events.push("retire-intent");
				}).pipe(Effect.andThen(Deferred.await(retiring)), Effect.andThen(owner.retireFx)),
			})),
		),
	);
	const hostLayer = Layer.effect(
		EditorProjectHost,
		Effect.acquireRelease(
			Effect.succeed({
				readServiceStatusFx: Effect.succeed({
					type: "ready" as const,
				}),
			}),
			() =>
				Effect.sync(() => {
					events.push("host-released");
				}),
		),
	);
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.mergeAll(gameLayer, hostLayer, Layer.succeed(BackendConnection, connection)),
		),
	);
	mocks.launcherFx.mockReturnValue(
		Deferred.succeed(started, undefined).pipe(
			Effect.andThen(Effect.promise(() => lateAdmission)),
			Effect.andThen(Effect.die("Late bootstrap must stay interrupted.")),
		),
	);
	mocks.renderFn.mockImplementation((view) => {
		events.push("terminal-render");
		root.render(view);
	});
	const router = Effect.runSync(
		createSerakkiRouterFx({
			rendererRuntime: RendererRuntime,
		}),
	);
	const navigateFn = vi.spyOn(router, "navigate").mockResolvedValue(undefined);
	const loadFn = vi.spyOn(router, "load");
	const bootstrap = RendererRuntime.runPromiseExit(
		bootstrapRendererFx(router).pipe(Effect.provideService(Scope.Scope, RendererRuntime.scope)),
	);
	try {
		await Effect.runPromise(Deferred.await(started));
		await act(async () => root.render(<RouterProvider router={router} />));
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="SessionReplacedPage"]')).not.toBeNull(),
		);
		expect(loadFn).toHaveBeenCalled();
		loadFn.mockClear();
		await act(async () => replaceFn?.());
		expect(events).toEqual([
			"retire-intent",
			"terminal-render",
		]);
		expect(window.location.pathname).toBe("/session-replaced");
		expect(router.history.location.href).toBe("/session-replaced");
		expect(loadFn).not.toHaveBeenCalled();
		expect(mocks.renderFn).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				type: SessionReplacedView,
			}),
		);
		replaceFn?.();
		releaseAdmissionFn?.();
		await bootstrap;
		expect(mocks.renderFn).toHaveBeenCalledOnce();
		expect(events).not.toContain("host-released");
		Effect.runSync(Deferred.succeed(retiring, undefined));
		await vi.waitFor(() => expect(events).toContain("host-released"));
		expect(events).toEqual([
			"retire-intent",
			"terminal-render",
			"host-released",
		]);
		expect(RendererRuntime.scope.state._tag).toBe("Closed");
		const terminal = mocks.renderFn.mock.calls[0]?.[0];
		terminal.props.onContinueFn();
		expect(navigateFn).toHaveBeenCalledExactlyOnceWith({
			to: "/",
			reloadDocument: true,
			ignoreBlocker: true,
		});
	} finally {
		await act(async () => root.unmount());
		releaseAdmissionFn?.();
		Effect.runSync(Deferred.succeed(retiring, undefined));
		await RendererRuntime.dispose();
	}
});

it.each([
	"shutdown",
	"failed-admission",
] as const)("retires readiness and native drag before host release after %s", async (mode) => {
	const { RendererRuntime } = await import("~/application-runtime/service/RendererRuntime");
	const { bootstrapRendererFx } = await import("~/renderer-bootstrap/ui/bootstrapRendererFx");
	const { createSerakkiRouterFx } = await import("~/createSerakkiRouterFx");
	const { EditorServiceStatusAtom } = await import(
		"~/project-authoring/atom/EditorServiceStatusAtom"
	);
	const { RendererAtomRegistry } = await import(
		"~/application-runtime/atom/RendererAtomRegistry"
	);
	const events: string[] = [];
	const started = Effect.runSync(Deferred.make<void>());
	const completed = Effect.runSync(Deferred.make<void>());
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
				EditorProjectHost,
				Effect.acquireRelease(Effect.succeed(host), () =>
					Effect.sync(() => events.push("host-released")),
				),
			).pipe(
				Layer.provideMerge(
					Layer.succeed(BackendConnection, {
						baseUrl: "http://localhost/api",
						clientId: "browser",
						fetchFn: fetch,
						readyFx: Effect.void,
						subscribeSessionReplacedFn: () => () => {},
					}),
				),
			),
		),
	);
	mocks.launcherFx.mockReturnValue(
		mode === "shutdown"
			? Effect.never
			: Deferred.await(started).pipe(Effect.andThen(Effect.die("Launcher admission failed"))),
	);
	const before = RendererAtomRegistry.get(EditorServiceStatusAtom);
	const bootstrap = RendererRuntime.runPromiseExit(
		bootstrapRendererFx(
			Effect.runSync(
				createSerakkiRouterFx({
					rendererRuntime: RendererRuntime,
				}),
			),
		).pipe(Effect.provideService(Scope.Scope, RendererRuntime.scope)),
	);
	try {
		await Effect.runPromise(Deferred.await(started));
		if (mode === "failed-admission") {
			await bootstrap;
			expect(events).toEqual([
				"read-interrupted",
			]);
		} else {
			const drag = new Event("dragstart", {
				bubbles: true,
				cancelable: true,
			});
			document.querySelector("a")?.dispatchEvent(drag);
			expect(drag.defaultPrevented).toBe(true);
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
		expect(RendererAtomRegistry.get(EditorServiceStatusAtom)).toBe(before);
		const drag = new Event("dragstart", {
			bubbles: true,
			cancelable: true,
		});
		document.querySelector("a")?.dispatchEvent(drag);
		expect(drag.defaultPrevented).toBe(false);
	} finally {
		await RendererRuntime.dispose();
	}
});
