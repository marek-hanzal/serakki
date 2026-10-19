import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";
import { createElectronDiagnosticsFilesFx } from "~/application-diagnostics/fx/createElectronDiagnosticsFilesFx";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect, Layer, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import * as Reactivity from "effect/reactivity/Reactivity";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { createBrowserRendererLifecycleFx } from "~/application-runtime/fx/createBrowserRendererLifecycleFx";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";
import { Route as MainMenuRouteDefinition } from "~/@routes/desktop/_launcher/main-menu";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";

// Feature lifecycle is registry-local here; process supervision has its owning regression suite.
vi.mock("~/application-runtime/service/RendererRuntime", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/application-runtime/service/RendererRuntime")>();
	return {
		...original,
		RendererRuntime: {
			contextEffect: original.RendererRuntime.contextEffect,
			runAtomCommandFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
		},
	};
});
const build = vi.hoisted(
	(): {
		mode: "game" | "mini";
	} => ({
		mode: "game",
	}),
);
vi.mock("~/application-build/constant/SerakkiBuild", () => ({
	SerakkiBuild: build,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
const MainMenuRoute = MainMenuRouteDefinition.options.component;
if (MainMenuRoute === undefined) throw new Error("Main menu route component is missing.");

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

describe("MainMenu", () => {
	it.each([
		{
			saved: false,
			mode: "game" as const,
			nativeExit: true,
		},
		{
			saved: true,
			mode: "game" as const,
			nativeExit: true,
		},
		{
			saved: false,
			mode: "mini" as const,
			nativeExit: true,
		},
		{
			saved: false,
			mode: "game" as const,
			nativeExit: false,
		},
	])(
		"admits $mode menu actions (saved=$saved, nativeClose=$nativeExit)",
		async ({ saved, mode, nativeExit = true }) => {
			build.mode = mode;
			let resolveExportFn: ((saved: boolean) => void) | undefined;
			const exportFn = vi.fn(
				() =>
					new Promise<boolean>((resolve) => {
						resolveExportFn = resolve;
					}),
			);
			Object.defineProperty(window, "serakki", {
				configurable: true,
				value: {
					diagnostics: {
						exportFn,
					},
				},
			});
			vi.spyOn(MainMenuRouteDefinition, "useLoaderData").mockReturnValue({
				packageId: "selected-metadata-id",
				saves: saved
					? [
							{
								slot: "current",
								savedAt: 1,
							},
						]
					: [],
			});
			let resolveClose: (() => void) | undefined;
			const requestClose = vi.fn(
				() =>
					new Promise<void>((resolve) => {
						resolveClose = resolve;
					}),
			);
			const catalogState = {
				type: "ready" as const,
				games: [
					{
						packageId: "competing-bundled",
						contentHash: "b".repeat(64),
						title: "Other Game",
						runtime: "mini" as const,
						version: "1.0",
						serakki: "1",
						projectRevision: 1,
						source: "bundled" as const,
					},
					{
						packageId: "selected-metadata-id",
						contentHash: "a".repeat(64),
						title: "Serakki",
						runtime: "mini" as const,
						version: "1.0",
						serakki: "1",
						projectRevision: 1,
						source: "bundled" as const,
					},
				],
			};
			const catalogStateRef = Effect.runSync(
				SubscriptionRef.make<GameDirectoryCatalog.State>(catalogState),
			);
			const catalog: GameDirectoryCatalog = {
				awaitIdleFx: Effect.void,
				state: catalogStateRef,
				refreshFx: Effect.void,
				importFileFx: () => Effect.die("unused"),
				installFx: () => Effect.die("unused"),
				removeFx: () => Effect.die("unused"),
			};
			const selectedGameDirectoryCatalog0 = catalog;
			const selectedRendererLifecycle0: RendererLifecycle = nativeExit
				? Effect.runSync(
						createRendererLifecycleFx(() => ({
							onSystemPauseFn: () => () => undefined,
							onCloseFailedFn: () => () => undefined,
							forceCloseFn: () => undefined,
							requestCloseFn: requestClose,
							waitUntilVisibleFn: () => Promise.resolve(performance.now()),
						})),
					)
				: Effect.runSync(createBrowserRendererLifecycleFx);
			const registry = AtomRegistry.make({
				initialValues: [
					[
						RendererCommandRuntime.layer,
						Layer.mergeAll(
							Layer.succeed(GameDirectoryCatalog, selectedGameDirectoryCatalog0),
							Layer.effect(
								DiagnosticsFiles,
								createElectronDiagnosticsFilesFx(
									() => readTestRendererApiFn().diagnostics,
								),
							),
							Layer.succeed(RendererLifecycle, selectedRendererLifecycle0),
							Layer.effect(
								ApplicationDiagnostics,
								createTestApplicationDiagnosticsFx(
									() => readTestRendererApiFn()?.diagnostics,
								),
							),
						).pipe(Layer.provideMerge(Reactivity.layer)),
					],
				],

				defaultIdleTTL: 400,
				scheduleTask,
			});
			registries.push(registry);
			registry.set(GameDirectoryCatalogOwnerAtom, selectedGameDirectoryCatalog0);
			registry.set(RendererLifecycleOwnerAtom, selectedRendererLifecycle0);
			registry.set(LauncherStartupConfigAtom, {
				heroUrl: "/hero.png",
				bootstrapFx: Effect.die("Menu must consume its admitted loader result."),
			});
			const App = () =>
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(TranslationTestProvider, undefined, createElement(MainMenuRoute)),
				);
			const rootRoute = createRootRoute({
				component: Outlet,
			});
			const desktop = createRoute({
				getParentRoute: () => rootRoute,
				path: "desktop",
			});
			const launcher = createRoute({
				getParentRoute: () => desktop,
				id: "_launcher",
			});
			const menu = createRoute({
				getParentRoute: () => launcher,
				path: "main-menu",
				component: App,
			});
			const router = createRouter({
				routeTree: rootRoute.addChildren([
					desktop.addChildren([
						launcher.addChildren([
							menu,
						]),
					]),
				]),
				history: createMemoryHistory({
					initialEntries: [
						"/desktop/main-menu",
					],
				}),
			});
			await router.load();
			const container = document.createElement("div");
			document.body.append(container);
			const root = createRoot(container);
			roots.push(root);
			await act(async () =>
				root.render(
					createElement(RouterProvider, {
						router,
					}),
				),
			);

			const play = Array.from(container.querySelectorAll("a")).find(
				(link) => link.textContent?.trim() === (saved ? "Continue" : "New Game"),
			);
			expect(play?.getAttribute("href")).toContain(
				"/desktop/action/load-game/selected-metadata-id",
			);
			if (saved) {
				const newGame = Array.from(container.querySelectorAll("button")).find(
					(button) => button.textContent === "New Game",
				)!;
				await act(async () => newGame.click());
				const confirmed = container.querySelector<HTMLAnchorElement>(
					'[data-ui="MainMenuNewGameConfirmation"] a',
				);
				expect(confirmed?.getAttribute("href")).toContain("newGame=true");
				// Let React/Link handle the modifier, then suppress jsdom's native new-tab fallback.
				const preventNativeFn = (event: MouseEvent) => event.preventDefault();
				window.addEventListener("click", preventNativeFn, {
					once: true,
				});
				try {
					await act(async () =>
						confirmed?.dispatchEvent(
							new MouseEvent("click", {
								bubbles: true,
								cancelable: true,
								metaKey: true,
							}),
						),
					);
					expect(
						container.querySelector('[data-ui="MainMenuNewGameConfirmation"] a'),
					).toBe(confirmed);
					expect(router.state.location.pathname).toBe("/desktop/main-menu");
				} finally {
					window.removeEventListener("click", preventNativeFn);
				}
				await act(async () =>
					container
						.querySelector<HTMLButtonElement>(
							'[data-ui="MainMenuNewGameConfirmation"] button',
						)!
						.click(),
				);
				expect(
					container.querySelector('[data-ui="MainMenuNewGameConfirmation"] a'),
				).toBeNull();
			}
			await act(async () => {
				await Effect.runPromise(
					SubscriptionRef.set(catalogStateRef, {
						type: "ready",
						games: [
							catalogState.games[1]!,
						],
					}),
				);
			});
			await vi.waitFor(() =>
				expect(container.textContent).toContain(saved ? "Continue" : "New Game"),
			);
			const games = Array.from(container.querySelectorAll("a")).find(
				(link) => link.textContent === "My Games",
			);
			expect(games?.getAttribute("href")).toBe("/desktop/games");
			expect(
				Array.from(container.querySelectorAll("a")).some(
					(link) => link.textContent?.trim() === (saved ? "Continue" : "New Game"),
				),
			).toBe(true);
			expect(container.textContent).toContain("Settings");
			expect(container.textContent).toContain("About");
			await act(async () => {
				await Effect.runPromise(
					SubscriptionRef.set(catalogStateRef, {
						type: "ready",
						games: [],
					}),
				);
			});
			await vi.waitFor(() => {
				expect(container.querySelector('a[href*="/desktop/action/load-game/"]')).toBeNull();
			});
			expect(container.querySelector('a[href="/desktop/games"]')).not.toBeNull();
			const continueShortcut = new KeyboardEvent("keydown", {
				key: "c",
				cancelable: true,
			});
			await act(async () => {
				window.dispatchEvent(continueShortcut);
			});
			expect(continueShortcut.defaultPrevented).toBe(false);
			expect(
				container.querySelector<HTMLElement>('[data-ui="ExportDiagnostics"]')?.textContent,
			).toContain("Export diagnostics");
			expect(
				container.querySelector<HTMLElement>('[data-ui="SerakkiAppVersion"]')?.textContent,
			).toBe(`v${SerakkiAppVersion}`);
			const exportDiagnostics = container.querySelector<HTMLButtonElement>(
				'[data-ui="ExportDiagnostics"]',
			);
			if (exportDiagnostics === null) throw new Error("Expected diagnostics export button.");
			await act(async () => exportDiagnostics.click());
			await vi.waitFor(() => {
				expect(exportFn).toHaveBeenCalledOnce();
				expect(exportDiagnostics.disabled).toBe(true);
				expect(exportDiagnostics.querySelector(".animate-spin")).not.toBeNull();
			});
			await act(async () => {
				resolveExportFn?.(false);
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(exportDiagnostics.disabled).toBe(false));

			const exit = Array.from(container.querySelectorAll("button")).find(
				(button) => button.textContent === "Exit",
			);
			if (!nativeExit) {
				expect(exit).toBeUndefined();
				const shortcut = new KeyboardEvent("keydown", {
					key: "e",
					cancelable: true,
				});
				await act(async () => {
					window.dispatchEvent(shortcut);
				});
				expect(shortcut.defaultPrevented).toBe(false);
				expect(requestClose).not.toHaveBeenCalled();
				return;
			}

			if (!(exit instanceof HTMLButtonElement)) throw new Error("Expected Exit button.");
			await act(async () => {
				exit.click();
				exit.click();
				await Promise.resolve();
			});
			expect(requestClose).toHaveBeenCalledOnce();
			await vi.waitFor(() => expect(exit.disabled).toBe(true));
			await act(async () => {
				resolveClose?.();
				await Promise.resolve();
			});
		},
	);
});
