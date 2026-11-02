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
import { Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import * as Reactivity from "effect/reactivity/Reactivity";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { Route as StartupRouteDefinition } from "~/@routes/desktop/index";
import type { LauncherStartup } from "~/launcher/type/LauncherStartup";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { LauncherVisualReadyAtom } from "~/launcher/atom/LauncherVisualReadyAtom";

const StartupSplash = StartupRouteDefinition.options.component;
if (StartupSplash === undefined) throw new Error("Startup route component is missing.");

export namespace renderStartupSplashFx {
	export interface Props {
		readonly bootstrapFx: Effect.Effect<LauncherStartup.Result, unknown>;
		readonly catalog: GameDirectoryCatalog;
		readonly visualReady?: boolean;
		readonly beforeMainMenuLoadFn?: () => Promise<void>;
		readonly onFailureFn?: (cause: unknown) => void;
	}
}

/** Renders the startup route under a fresh real Atom registry. */
export const renderStartupSplashFx = Effect.fn("renderStartupSplashFx")(
	({
		bootstrapFx,
		catalog,
		visualReady,
		onFailureFn,
		beforeMainMenuLoadFn,
	}: renderStartupSplashFx.Props) =>
		Effect.promise(async () => {
			let resolveVisible!: (value: number) => void;
			const visible = new Promise<number>((resolve) => {
				resolveVisible = resolve;
			});
			const selectedGameDirectoryCatalog0 = catalog;
			const selectedRendererLifecycle0 = Effect.runSync(
				createRendererLifecycleFx(() => ({
					readSimulationPauseFn: () =>
						Promise.resolve({
							revision: 0,
							paused: false,
						}),
					onSimulationPauseFn: () => () => undefined,
					onSystemPauseFn: () => () => undefined,
					onCloseFailedFn: () => () => undefined,
					forceCloseFn: () => undefined,
					requestCloseFn: () => Promise.resolve(),
					waitUntilVisibleFn: () => visible,
				})),
			);
			const registry = AtomRegistry.make({
				initialValues: [
					[
						RendererCommandRuntime.layer,
						Layer.mergeAll(
							Layer.succeed(GameDirectoryCatalog, selectedGameDirectoryCatalog0),
							Layer.succeed(RendererLifecycle, selectedRendererLifecycle0),
						).pipe(Layer.provideMerge(Reactivity.layer)),
					],
					...(visualReady === undefined
						? []
						: [
								[
									LauncherVisualReadyAtom,
									visualReady,
								] as const,
							]),
				],

				defaultIdleTTL: 400,
				scheduleTask,
			});
			registry.set(GameDirectoryCatalogOwnerAtom, selectedGameDirectoryCatalog0);
			registry.set(RendererLifecycleOwnerAtom, selectedRendererLifecycle0);
			registry.set(LauncherStartupConfigAtom, {
				bootstrapFx,
				heroUrl: "/hero.png",
			});
			const Root = () =>
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(Outlet),
				);
			const rootRoute = createRootRoute({
				component: Root,
			});
			const desktopRoute = createRoute({
				getParentRoute: () => rootRoute,
				path: "desktop",
			});
			const indexRoute = createRoute({
				getParentRoute: () => desktopRoute,
				path: "/",
				component: StartupSplash,
				...(onFailureFn === undefined
					? {}
					: {
							onCatch: onFailureFn,
							errorComponent: () =>
								createElement("div", {
									"data-fatal": true,
								}),
						}),
			});
			const launcherRoute = createRoute({
				getParentRoute: () => desktopRoute,
				id: "_launcher",
			});
			const mainMenuRoute = createRoute({
				getParentRoute: () => launcherRoute,
				path: "main-menu",
				pendingMs: Infinity,
				loader: beforeMainMenuLoadFn,
				component: () => createElement("div", null, "Main menu route"),
			});
			const router = createRouter({
				defaultPendingComponent: LoadingScreen,
				defaultPendingMs: 1_000,
				routeTree: rootRoute.addChildren([
					desktopRoute.addChildren([
						indexRoute,
						launcherRoute.addChildren([
							mainMenuRoute,
						]),
					]),
				]),
				history: createMemoryHistory({
					initialEntries: [
						"/desktop",
					],
				}),
			});
			await router.load();
			const container = document.createElement("div");
			document.body.append(container);
			const root = createRoot(container);
			await act(async () => {
				root.render(
					createElement(RouterProvider, {
						router,
					}),
				);
			});
			return {
				container,
				registry,
				resolveVisible,
				root,
				router,
			};
		}),
);
