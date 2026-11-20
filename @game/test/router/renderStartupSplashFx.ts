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
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { Route as StartupRouteDefinition } from "~/@routes/_app/index";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { prepareLauncherHeroFx } from "~/launcher/fx/prepareLauncherHeroFx";
import { prepareGameLauncherStartupFx } from "~/launcher/fx/prepareGameLauncherStartupFx";
import { LoadingScreen } from "~/primitive/ui/LoadingScreen";
import { LauncherHeroReadyAtom } from "~/launcher/atom/LauncherHeroReadyAtom";

const StartupSplash = StartupRouteDefinition.options.component;
if (StartupSplash === undefined) throw new Error("Startup route component is missing.");

export namespace renderStartupSplashFx {
	export interface Props {
		readonly catalog: GameDirectoryCatalog;
		readonly visualReady?: boolean;
		readonly beforeMainMenuLoadFn?: () => Promise<void>;
		readonly onFailureFn?: (cause: unknown) => void;
	}
}

/** Renders the startup route under a fresh real Atom registry. */
export const renderStartupSplashFx = Effect.fn("renderStartupSplashFx")(
	({ catalog, visualReady, onFailureFn, beforeMainMenuLoadFn }: renderStartupSplashFx.Props) =>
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
					forceCloseFn: () => undefined,
					requestCloseFn: () => Promise.resolve(),
					waitUntilVisibleFn: () => visible,
				})),
			);
			const registry = AtomRegistry.make({
				defaultIdleTTL: 400,
				scheduleTask,
				initialValues:
					visualReady === undefined
						? []
						: [
								[
									LauncherHeroReadyAtom,
									visualReady,
								],
							],
			});
			registry.set(GameDirectoryCatalogOwnerAtom, selectedGameDirectoryCatalog0);
			registry.set(RendererLifecycleOwnerAtom, selectedRendererLifecycle0);
			registry.set(LauncherStartupConfigAtom, {
				heroUrl: "/hero.png",
				heroFx: prepareLauncherHeroFx({
					fallbackUrl: "/hero.png",
				}),
				startupFx: prepareGameLauncherStartupFx(),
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
				id: "_app",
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
						"/",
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
