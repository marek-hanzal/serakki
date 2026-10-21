import { type ReactNode, act } from "react";
import { createRoot } from "react-dom/client";
import {
	createMemoryHistory,
	createRootRouteWithContext,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect, Exit, Layer, Scope } from "effect";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import type { RootContext } from "~/application-shell/context/RootContext";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioHostNavigationProvider } from "~/authoring-shell/ui/StudioHostNavigationProvider";
import type { StudioHostNavigation } from "~/authoring-shell/type/StudioHostNavigation";
import { createStudioProjectIdViewFn } from "~/studio-entry/ui/createStudioProjectIdViewFn";
import { Route as DesktopStudioRoute } from "~/@routes/desktop/studio";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";

const captured = vi.hoisted(
	(): {
		backFn?: () => void;
	} => ({}),
);
// Capture the public PrimaryButton callback so a retired event can be invoked without React internals.
vi.mock("~/ui/ui/PrimaryButton", async (importOriginal) => {
	const original = await importOriginal<typeof import("~/ui/ui/PrimaryButton")>();
	return {
		...original,
		PrimaryButton: (props: {
			readonly children?: ReactNode;
			readonly disabled?: boolean;
			readonly onClick: () => void;
		}) => {
			captured.backFn = props.onClick;
			return <original.PrimaryButton {...props} />;
		},
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
export const removeFn = vi.fn<() => Promise<void>>(async () => undefined);
export const catalogIdleFn = vi.fn();
export const catalog = Effect.runSync(
	createGameDirectoryCatalogFx({
		listFx: Effect.succeed([]),
		removeFx: () => Effect.promise(() => removeFn()),
	}).pipe(Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage)),
);
beforeAll(() =>
	Effect.runPromise(
		RendererRuntime.installFx(
			Layer.succeed(GameDirectoryCatalog, {
				...catalog,
				awaitIdleFx: Effect.sync(catalogIdleFn).pipe(Effect.andThen(catalog.awaitIdleFx)),
			}),
		),
	),
);
beforeEach(() => {
	removeFn.mockReset().mockResolvedValue(undefined);
	delete captured.backFn;
});
afterAll(() => RendererRuntime.dispose());
let cleanupFn: (() => Promise<void>) | undefined;
afterEach(async () => {
	await cleanupFn?.();
	cleanupFn = undefined;
	vi.restoreAllMocks();
});

export const gateFn = () => {
	let resolve: () => void = () => undefined;
	let reject: (cause: unknown) => void = () => undefined;
	const promise = new Promise<void>((resolveFn, rejectFn) => {
		resolve = resolveFn;
		reject = rejectFn;
	});
	return {
		promise,
		resolve,
		reject,
	};
};

export const renderFn = async ({
	leaveFn = async () => undefined,
	desktopHost = false,
}: {
	readonly leaveFn?: StudioHostNavigation["leaveFn"];
	readonly desktopHost?: boolean;
} = {}) => {
	const rootRoute = createRootRouteWithContext<RootContext>()({
		component: desktopHost ? DesktopStudioRoute.options.component : Outlet,
	});
	const loadError = new Error("The project could not be read.");
	const projectRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		loader: () => {
			throw loadError;
		},
		errorComponent: createStudioProjectIdViewFn("/desktop/studio/$projectId").errorComponent,
	});
	const gamesRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/games",
		component: () => <p>Catalog</p>,
	});
	const context = createTestRootContextFn({
		rendererRuntime: RendererRuntime,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			projectRoute,
			gamesRoute,
		]),
		context,
		isServer: false,
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/studio/missing-a",
			],
		}),
	});
	await router.load();
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container, {
		onCaughtError: (error) => {
			if (error !== loadError) throw error;
		},
	});
	let navigation: StudioHostNavigation = {
		leaveFn,
	};
	const renderHostFn = async (next = navigation) => {
		navigation = next;
		await act(async () =>
			root.render(
				<TranslationTestProvider>
					<StudioHostNavigationProvider value={navigation}>
						<RouterProvider router={router} />
					</StudioHostNavigationProvider>
				</TranslationTestProvider>,
			),
		);
	};
	await renderHostFn();
	let mounted = true;
	const unmountFn = async () => {
		if (!mounted) return;
		mounted = false;
		await act(async () => root.unmount());
	};
	cleanupFn = async () => {
		await unmountFn();
		await Effect.runPromise(Scope.close(context.documentScope, Exit.void));
		container.remove();
	};
	const readBackFn = () => {
		if (captured.backFn === undefined) throw new Error("Recovery Back callback is missing.");
		return captured.backFn;
	};
	const readButtonFn = () => {
		const button = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioProjectErrorPage"] button',
		);
		if (button === null) throw new Error("Recovery Back button is missing.");
		return button;
	};
	readButtonFn();
	return {
		router,
		readBackFn,
		readButtonFn,
		renderHostFn,
		unmountFn,
		navigateFn: (projectId: string) =>
			act(async () => {
				await router.navigate({
					to: "/desktop/studio/$projectId",
					params: {
						projectId,
					},
				});
			}),
	};
};
