// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import { Outlet } from "@tanstack/react-router";
import { Cause, Effect, Exit } from "effect";
import { act, type PropsWithChildren, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { resolveRouteViewTransitionTypesFx } from "~/application-shell/fx/resolveRouteViewTransitionTypesFx";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { adoptTestGameEngineResourceFx } from "~test/support/createTestRendererRuntime";
import {
	clearSaveMock,
	createGame,
	createGameFxMock,
	createHarness,
	packageId,
	renderRouter,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "~test/router/GameLoadRouteLifecycle.test/fixture";

vi.mock("~/game-shell/ui/PlayableGameResources", () => ({
	PlayableGameResources: ({ children }: PropsWithChildren) => children,
}));
vi.mock("~/game-shell/ui/GameShell", () => ({
	GameShell: ({
		children,
		menu,
	}: PropsWithChildren<{
		menu: ReactNode;
	}>) => (
		<RegistryContext.Provider value={RendererAtomRegistry}>
			<GameMenuProvider>
				{children}
				{menu}
			</GameMenuProvider>
		</RegistryContext.Provider>
	),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeEach(() => {
	setUpGameLoadRouteTest();
	vi.useRealTimers();
});
afterEach(tearDownGameLoadRouteTest);

it.each([
	{
		action: "reset",
		preflight: "animation",
	},
	{
		action: "load",
		preflight: "animation",
	},
	{
		action: "load",
		preflight: "restore",
	},
] as const)(
	"keeps the readmitted Board when Back revokes $action during $preflight preflight",
	async ({ action, preflight }) => {
		const gate = Promise.withResolvers<void>();
		const raw = createGame();
		const session = await createTestGameSession({
			config: raw.config,
			startPaused: true,
		});
		const disposedFn = vi.fn();
		const promotedFn = vi.fn();
		const preparingFn = vi.fn(() => gate.promise);
		createGameFxMock.mockReturnValue(
			Effect.succeed({
				...raw,
				...session,
				disposeWithoutSaveFx: session.disposeWithoutSaveFx.pipe(
					Effect.andThen(Effect.sync(disposedFn)),
				),
				listSavesFx: Effect.succeed([
					{
						slot: "manual" as const,
						savedAt: 1_700_000_000_000,
					},
				]),
				prepareRestoreFx: () =>
					(preflight === "restore" ? Effect.promise(preparingFn) : Effect.void).pipe(
						Effect.as(Effect.sync(promotedFn)),
					),
			}),
		);
		const { rendererRuntime, router } = createHarness(`/desktop/game/${packageId}/board`);
		const resource = await rendererRuntime.runPromise(adoptTestGameEngineResourceFx(packageId));
		const desktop = router.routesById["/desktop"];
		const board = router.routesById["/desktop/game/$packageId/_scene/board"];
		const originalDesktop = desktop.options.component;
		const originalBoard = board.options.component;
		desktop.options.component = Outlet;
		board.options.component = () => <div data-ui="TestBoard" />;
		router.update({
			context: router.options.context,
			defaultPendingMs: Infinity,
			defaultViewTransition: {
				types: ({ fromLocation, toLocation, pathChanged }) =>
					Effect.runSync(
						resolveRouteViewTransitionTypesFx({
							fromMatches:
								fromLocation === undefined
									? undefined
									: router.matchRoutes(
											fromLocation.pathname,
											fromLocation.search,
										),
							toMatches: router.matchRoutes(toLocation.pathname, toLocation.search),
							pathChanged,
						}),
					),
			},
		});
		await router.load();
		const container = await renderRouter(router);
		const descriptors = {
			active: Object.getOwnPropertyDescriptor(document, "activeViewTransition"),
			start: Object.getOwnPropertyDescriptor(document, "startViewTransition"),
			css: Object.getOwnPropertyDescriptor(window, "CSS"),
		};
		const activeReadFn = vi.fn(() => ({
			finished: gate.promise,
		}));
		const startNativeFn = vi.fn(
			(options: StartViewTransitionOptions | ViewTransitionUpdateCallback) => {
				gate.resolve();
				const updateFn = typeof options === "function" ? options : options.update;
				const completion = Promise.resolve().then(() => updateFn?.());
				return {
					finished: completion,
					ready: completion,
					updateCallbackDone: completion,
					skipTransition: () => {},
					types: new Set<string>(),
				};
			},
		);
		if (preflight === "animation") {
			Object.defineProperty(window, "CSS", {
				configurable: true,
				value: {
					supports: () => true,
				},
			});
			Object.defineProperty(document, "activeViewTransition", {
				configurable: true,
				get: activeReadFn,
			});
			Object.defineProperty(document, "startViewTransition", {
				configurable: true,
				value: startNativeFn,
			});
			vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
			vi.spyOn(document, "hidden", "get").mockReturnValue(false);
		}
		const currentFn = () =>
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			);
		const executing = vi.spyOn(rendererRuntime, "runPromiseExit");
		const navigating = vi.spyOn(router, "navigate");
		let pending: Promise<unknown> | undefined;
		try {
			if (action === "reset") {
				await act(async () =>
					window.dispatchEvent(
						new KeyboardEvent("keydown", {
							key: "Escape",
							cancelable: true,
						}),
					),
				);
				const start = container.querySelector<HTMLButtonElement>(
					'[data-action="start over"]',
				);
				expect(start).not.toBeNull();
				await vi.waitFor(() => expect(start?.disabled).toBe(false));
				await act(async () => start?.click());
				const confirm = container.querySelector<HTMLButtonElement>(
					'[data-action="confirm game reset"]',
				);
				expect(confirm?.disabled).toBe(false);
				await act(async () => confirm?.click());
			} else {
				await act(async () =>
					window.dispatchEvent(
						new KeyboardEvent("keydown", {
							key: "F9",
							cancelable: true,
						}),
					),
				);
			}
			await vi.waitFor(() => expect(navigating).toHaveBeenCalled());
			pending = navigating.mock.results[0]?.value;
			await vi.waitFor(() =>
				expect(preflight === "animation" ? activeReadFn : preparingFn).toHaveBeenCalled(),
			);
			expect(router.state.location.pathname).toBe(
				`/desktop/game/${packageId}/action/${action}`,
			);
			const execution = executing.mock.results.at(-1);
			if (!execution || execution.type !== "return")
				throw new Error("Missing action execution.");
			await act(async () => router.history.back());
			await vi.waitFor(() => expect(router.state.status).toBe("idle"));
			expect(currentFn()).toBe(resource);
			expect(resource.game.presentation.isRetiredFn()).toBe(false);
			expect(startNativeFn).not.toHaveBeenCalled();
			await act(async () => {
				gate.resolve();
				await pending;
				await execution.value;
			});
			expect(router.state.location.pathname).toBe(`/desktop/game/${packageId}/board`);
			expect(router.state.status).toBe("idle");
			expect(container.querySelector('[data-ui="TestBoard"]')).not.toBeNull();
			expect(currentFn()).toBe(resource);
			expect(resource.getCriticalFailureFn()).toBeNull();
			expect(resource.game.presentation.isRetiredFn()).toBe(false);
			const exit = await execution.value;
			expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			await expect(resource.game.runFn(Effect.succeed("live"))).resolves.toBe("live");
			expect(disposedFn).not.toHaveBeenCalled();
			expect(clearSaveMock).not.toHaveBeenCalled();
			expect(promotedFn).not.toHaveBeenCalled();
		} finally {
			gate.resolve();
			await pending;
			for (const [target, key, descriptor] of [
				[
					document,
					"activeViewTransition",
					descriptors.active,
				],
				[
					document,
					"startViewTransition",
					descriptors.start,
				],
				[
					window,
					"CSS",
					descriptors.css,
				],
			] as const) {
				if (descriptor) Object.defineProperty(target, key, descriptor);
				else Reflect.deleteProperty(target, key);
			}
			desktop.options.component = originalDesktop;
			board.options.component = originalBoard;
			await Effect.runPromise(session.disposeWithoutSaveFx);
		}
	},
);
