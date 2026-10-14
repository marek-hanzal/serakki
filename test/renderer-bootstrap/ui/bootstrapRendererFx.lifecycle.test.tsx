// @vitest-environment jsdom

import { Deferred, Effect, Layer, Scope } from "effect";
import { beforeEach, expect, it, vi } from "vitest";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";

const mocks = vi.hoisted(() => ({
	routerFx: vi.fn(),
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
	bootstrapLauncherFx: () => Effect.void,
}));
vi.mock("~/createSerakkiRouterFx", () => ({
	createSerakkiRouterFx: mocks.routerFx,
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
	const { SessionReplacedView } = await import("~/application-shell/ui/SessionReplacedView");
	const { GameEngineResourceFx } = await import("~/installed-game/service/GameEngineResourceFx");
	const { createGameEngineResourceServiceFx } = await import(
		"~/installed-game/fx/createGameEngineResourceServiceFx"
	);
	const events: string[] = [];
	const retiring = Effect.runSync(Deferred.make<void>());
	const started = Effect.runSync(Deferred.make<void>());
	let releaseRouterFn: (() => void) | undefined;
	const lateRouter = new Promise<void>((resolve) => {
		releaseRouterFn = resolve;
	});
	let replaceFn: (() => void) | undefined;
	const connection = {
		baseUrl: "http://localhost/api",
		clientId: "browser",
		fetchFn: fetch,
		readyFx: Effect.void,
		subscribeFn: (listenerFn: (event: { readonly type: "session-replaced" }) => void) => {
			replaceFn = () =>
				listenerFn({
					type: "session-replaced",
				});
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
	mocks.routerFx.mockReturnValue(
		Deferred.succeed(started, undefined).pipe(
			Effect.andThen(Effect.promise(() => lateRouter)),
			Effect.andThen(Effect.die("Late bootstrap must stay interrupted.")),
		),
	);
	mocks.renderFn.mockImplementation(() => {
		events.push("terminal-render");
	});
	const bootstrap = RendererRuntime.runPromiseExit(
		bootstrapRendererFx().pipe(Effect.provideService(Scope.Scope, RendererRuntime.scope)),
	);
	try {
		await Effect.runPromise(Deferred.await(started));
		replaceFn?.();
		expect(events).toEqual([
			"retire-intent",
			"terminal-render",
		]);
		expect(window.location.pathname).toBe("/session-replaced");
		expect(mocks.renderFn).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				type: SessionReplacedView,
			}),
		);
		replaceFn?.();
		releaseRouterFn?.();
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
	} finally {
		releaseRouterFn?.();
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
						subscribeFn: () => () => {},
					}),
				),
			),
		),
	);
	mocks.routerFx.mockReturnValue(
		mode === "shutdown"
			? Effect.never
			: Deferred.await(started).pipe(Effect.andThen(Effect.die("Router admission failed"))),
	);
	const before = RendererAtomRegistry.get(EditorServiceStatusAtom);
	const bootstrap = RendererRuntime.runPromiseExit(
		bootstrapRendererFx().pipe(Effect.provideService(Scope.Scope, RendererRuntime.scope)),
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
