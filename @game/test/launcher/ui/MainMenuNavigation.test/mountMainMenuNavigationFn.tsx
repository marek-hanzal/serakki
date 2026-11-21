// long-file: 255 lines; one Main Menu route harness: host stubs, catalog state, router tree and mount share one render lifetime.
import { RegistryContext, scheduleTask, useAtomValue } from "@effect/atom-react";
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
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { Route as MainMenuRoute } from "~/@routes/_app/_launcher/main-menu";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import type { RendererLifecycleError } from "~/application-runtime/error/RendererLifecycleError";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { CatalogAtom } from "~/game-catalog/atom/CatalogAtom";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { prepareLauncherHeroFx } from "~/launcher/fx/prepareLauncherHeroFx";
import { prepareGameLauncherStartupFx } from "~/launcher/fx/prepareGameLauncherStartupFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { DiagnosticsFiles } from "~/application-diagnostics/service/DiagnosticsFiles";

import * as NavigationController from "~/launcher/ui/useMainMenuNavigationController";

vi.mock("~/launcher/fx/prepareLauncherHeroFx", () => ({
	prepareLauncherHeroFx: ({ fallbackUrl }: { fallbackUrl: string }) =>
		Effect.succeed({
			url: fallbackUrl,
		}),
}));

let closeRequestFx: NonNullable<RendererLifecycle["requestCloseFx"]> = Effect.void;
let exportRequestFx: DiagnosticsFiles["exportFx"];
const lifecycle: RendererLifecycle = {
	requestCloseFx: Effect.suspend(() => closeRequestFx),
	waitUntilVisibleFx: Effect.succeed(0),
	subscribeSimulationPauseFx: () => Effect.void,
	subscribeSystemPauseFx: () => Effect.void,
};
beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.mergeAll(
				Layer.succeed(RendererLifecycle, lifecycle),
				Layer.succeed(DiagnosticsFiles, {
					get exportFx() {
						return exportRequestFx;
					},
				}),
				Layer.effect(
					ApplicationDiagnostics,
					createTestApplicationDiagnosticsFx(() => undefined),
				),
			),
		),
	),
);
afterAll(() => RendererRuntime.dispose());

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	closeRequestFx = Effect.void;
	exportRequestFx = undefined;
	vi.restoreAllMocks();
});
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

export const mountMainMenuNavigationFn = async ({
	beforeLoadFn = () => Promise.resolve(),
	requestCloseFx = Effect.void,
	diagnosticsExportFx,
}: {
	readonly beforeLoadFn?: () => Promise<void>;
	readonly requestCloseFx?: Effect.Effect<void, RendererLifecycleError>;
	readonly diagnosticsExportFx?: Effect.Effect<boolean, unknown>;
} = {}) => {
	const useController = NavigationController.useMainMenuNavigationController;
	let controller: NavigationController.useMainMenuNavigationController.Output | undefined;
	vi.spyOn(NavigationController, "useMainMenuNavigationController").mockImplementation(
		(props) => {
			controller = useController(props);
			return controller;
		},
	);
	const exportFn = vi.fn();
	const listener = vi.spyOn(window, "addEventListener");
	const data = vi.spyOn(MainMenuRoute, "useLoaderData").mockReturnValue({
		packageId: "alpha",
		saves: [
			{
				slot: "current",
				savedAt: 1,
			},
		],
	});
	const catalogState = {
		type: "ready" as const,
		games: [
			{
				packageId: "alpha",
				contentHash: "a".repeat(64),
				title: "Alpha",
				version: "1.0",
				serakki: "0.5.2",
				source: "bundled" as const,
			},
		],
	};
	const state = Effect.runSync(SubscriptionRef.make<GameDirectoryCatalog.State>(catalogState));
	const catalog: GameDirectoryCatalog = {
		state,
		awaitIdleFx: Effect.void,
		refreshFx: Effect.void,
		importFileFx: () => Effect.die("unused"),

		removeFx: () => Effect.die("unused"),
	};
	const closeFn = vi.fn();
	closeRequestFx = Effect.sync(closeFn).pipe(Effect.andThen(requestCloseFx));
	exportRequestFx =
		diagnosticsExportFx === undefined
			? undefined
			: Effect.sync(exportFn).pipe(Effect.andThen(diagnosticsExportFx));
	const registry = AtomRegistry.make({
		scheduleTask,
		defaultIdleTTL: 400,
	});
	registry.set(GameDirectoryCatalogOwnerAtom, catalog);
	registry.set(RendererLifecycleOwnerAtom, lifecycle);
	registry.set(LauncherStartupConfigAtom, {
		heroUrl: "/hero.png",
		heroFx: prepareLauncherHeroFx({
			fallbackUrl: "/hero.png",
		}),
		startupFx: prepareGameLauncherStartupFx(),
	});
	const Menu = MainMenuRoute.options.component;
	if (!Menu) throw new Error("Missing MainMenu route.");
	const rootRoute = createRootRoute({
		component: Outlet,
	});
	const desktop = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const launcher = createRoute({
		getParentRoute: () => desktop,
		id: "_launcher",
	});
	const menu = createRoute({
		getParentRoute: () => launcher,
		path: "main-menu",
		// The mocked loader data is re-read with each catalog update, as a Router reload would re-read it.
		component: () => {
			useAtomValue(CatalogAtom);
			return <Menu />;
		},
	});
	const settings = createRoute({
		getParentRoute: () => launcher,
		path: "settings",
		beforeLoad: beforeLoadFn,
		component: () => <div data-ui="OtherPage" />,
	});
	const about = createRoute({
		getParentRoute: () => launcher,
		path: "about",
		beforeLoad: beforeLoadFn,
		component: () => <div data-ui="OtherPage" />,
	});
	const games = createRoute({
		getParentRoute: () => launcher,
		path: "games",
		// This gate models a departure; rendering the catalog link only preloads its route.
		beforeLoad: ({ preload }) => (preload ? undefined : beforeLoadFn()),
		component: () => <div data-ui="OtherPage" />,
	});
	const game = createRoute({
		getParentRoute: () => desktop,
		path: "enter-game/$packageId",
		beforeLoad: beforeLoadFn,
		component: () => <div data-ui="AcceptedGame" />,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			desktop.addChildren([
				launcher.addChildren([
					menu,
					settings,
					about,
					games,
				]),
				game,
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/main-menu",
			],
		}),
		defaultPendingMs: 60_000,
		defaultPendingMinMs: 0,
	});
	const navigateFn = router.navigate;
	const navigation = vi.spyOn(router, "navigate");
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		host.remove();
		router.history.destroy();
		registry.dispose();
	});
	await router.load();
	const renderFn = () =>
		act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<RouterProvider router={router} />
				</RegistryContext.Provider>,
			),
		);
	await renderFn();
	const retained = listener.mock.calls.findLast(([event]) => event === "keydown")?.[1];
	if (typeof retained !== "function") throw new Error("Missing MainMenu listener.");
	return {
		router,
		navigation,
		navigateFn,
		host,
		registry,
		closeFn,
		data,
		state,
		catalogState,
		lifecycle,
		renderFn,
		retained,
		exportFn,
		readControllerFn: () => {
			if (!controller) throw new Error("Missing Main Menu controller.");
			return controller;
		},
	};
};
