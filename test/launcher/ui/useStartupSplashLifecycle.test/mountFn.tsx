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
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import type { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { LauncherSplashCompletedAtom } from "~/launcher/atom/LauncherSplashCompletedAtom";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { useStartupSplashLifecycle } from "~/launcher/ui/useStartupSplashLifecycle";

const probes = vi.hoisted(() => ({
	retryFn: vi.fn(),
}));

// Bootstrap contents and retry policy have lower-layer suites; this fixture owns only UI admission.
vi.mock("~/launcher/atom/LauncherStartupAtom", async () => {
	const Atom = await import("effect/reactivity/Atom");
	return {
		LauncherStartupAtom: Atom.make(
			AsyncResult.success({
				accent: "blue",
				defaultPackageId: null,
				cheatsAvailable: false,
				sound: {
					master: 100,
					music: 100,
					sfx: 100,
				},
			}),
		).pipe(Atom.keepAlive),
	};
});
vi.mock("~/launcher/atom/LauncherVisualReadyAtom", async () => {
	const Atom = await import("effect/reactivity/Atom");
	return {
		LauncherVisualReadyAtom: Atom.make(true).pipe(Atom.keepAlive),
	};
});
vi.mock("~/launcher/atom/retryLauncherStartupAtom", async () => {
	const Atom = await import("effect/reactivity/Atom");
	return {
		retryLauncherStartupAtom: Atom.fn((_: void) => Effect.sync(probes.retryFn)),
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	vi.restoreAllMocks();
	vi.useRealTimers();
	probes.retryFn.mockClear();
});

export const lifecycleFn = (
	waitUntilVisibleFx: RendererLifecycle["waitUntilVisibleFx"] = Effect.succeed(0),
): RendererLifecycle => ({
	waitUntilVisibleFx,
	subscribeSimulationPauseFx: () => Effect.void,
	subscribeSystemPauseFx: () => Effect.void,
	subscribeCloseFailuresFx: () => Effect.void,
});

export const mountFn = async ({
	lifecycle = lifecycleFn(),
	beforeMenuLoadFn = () => Promise.resolve(),
	startupFailure = false,
}: {
	readonly lifecycle?: RendererLifecycle;
	readonly beforeMenuLoadFn?: () => Promise<void>;
	readonly startupFailure?: boolean;
} = {}) => {
	const registry = AtomRegistry.make({
		initialValues: startupFailure
			? [
					[
						LauncherStartupAtom,
						AsyncResult.fail(new Error("Synthetic startup failure")),
					],
				]
			: [],
		scheduleTask,
		defaultIdleTTL: 400,
	});
	registry.set(RendererLifecycleOwnerAtom, lifecycle);
	let current: useStartupSplashLifecycle.Output | undefined;
	const Probe = () => {
		current = useStartupSplashLifecycle();
		return (
			<section data-ui="SplashProbe">
				<pre>{JSON.stringify(current.view)}</pre>
				<button
					data-action="skip splash"
					onClick={current.skipFn}
				>
					Skip
				</button>
				<button
					data-action="retry startup"
					onClick={current.retryFn}
				>
					Retry
				</button>
			</section>
		);
	};
	const rootRoute = createRootRoute({
		component: Outlet,
	});
	const desktop = createRoute({
		getParentRoute: () => rootRoute,
		path: "desktop",
	});
	const splash = createRoute({
		getParentRoute: () => desktop,
		path: "/",
		component: Probe,
	});
	const launcher = createRoute({
		getParentRoute: () => desktop,
		id: "_launcher",
	});
	const menu = createRoute({
		getParentRoute: () => launcher,
		path: "main-menu",
		beforeLoad: beforeMenuLoadFn,
		component: () => <div data-ui="MenuProbe" />,
	});
	const settings = createRoute({
		getParentRoute: () => launcher,
		path: "settings",
		component: () => <div data-ui="SettingsProbe" />,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			desktop.addChildren([
				splash,
				launcher.addChildren([
					menu,
					settings,
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/",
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
	await act(async () =>
		root.render(
			<StrictMode>
				<RegistryContext value={registry}>
					<RouterProvider router={router} />
				</RegistryContext>
			</StrictMode>,
		),
	);
	const readFn = () => {
		if (!current) throw new Error("Missing Splash probe.");
		return current;
	};
	return {
		host,
		registry,
		router,
		navigateFn,
		navigation,
		readFn,
		completedFn: () => registry.get(LauncherSplashCompletedAtom),
	};
};

export const retryProbeFn = () => probes.retryFn;
