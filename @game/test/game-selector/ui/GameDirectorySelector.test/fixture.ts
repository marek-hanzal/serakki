import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { Effect, Layer } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { act, Component, createElement, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { YourGames } from "~/game-selector/ui/YourGames";
import { Route as EnterGameRoute } from "~/@routes/desktop/enter-game/$packageId";
import { delegateSelectorServiceFn } from "./delegateSelectorServiceFn";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
let selectorCase:
	| {
			readonly catalog: GameDirectoryCatalog;
			readonly selection?: GameDirectorySelection;
			readonly storage?: GameDirectoryStorage;
	  }
	| undefined;
const selectorLayer = Layer.mergeAll(
	Layer.effect(
		GameDirectoryCatalog,
		Effect.map(GameDirectoryCatalog, (service) =>
			delegateSelectorServiceFn(service, () => selectorCase?.catalog),
		),
	),
	Layer.effect(
		GameDirectorySelection,
		Effect.map(GameDirectorySelection, (service) =>
			delegateSelectorServiceFn(service, () => selectorCase?.selection),
		),
	),
	Layer.effect(
		GameDirectoryStorage,
		Effect.map(GameDirectoryStorage, (service) =>
			delegateSelectorServiceFn(service, () => selectorCase?.storage),
		),
	),
).pipe(Layer.provideMerge(TestRendererLayer));
beforeAll(() => Effect.runSync(RendererRuntime.installFx(selectorLayer)));
afterAll(() => RendererRuntime.dispose());

class SelectorFailureBoundary extends Component<
	PropsWithChildren,
	{
		failed: boolean;
	}
> {
	state = {
		failed: false,
	};
	static getDerivedStateFromError() {
		return {
			failed: true,
		};
	}
	render() {
		return this.state.failed ? null : this.props.children;
	}
}
export const cleanupGameDirectorySelectorTests = async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	selectorCase = undefined;
	document.body.replaceChildren();
	Reflect.deleteProperty(window, "serakki");
};

export const buttonByText = (container: ParentNode, text: string) => {
	const button = Array.from(container.querySelectorAll("button")).find(
		(candidate) => candidate.textContent === text,
	);
	if (!(button instanceof HTMLButtonElement)) throw new Error(`Expected ${text} button.`);
	return button;
};

export const renderGameDirectorySelector = async ({
	catalog,
	selectImportFileFn = () => Promise.resolve("/selected/game"),

	directoryStorage,
	directorySelection,
	beforeOpenFn,
}: {
	readonly catalog: GameDirectoryCatalog;
	readonly selectImportFileFn?: () => Promise<string | null>;
	readonly directoryStorage?: GameDirectoryStorage;
	readonly directorySelection?: GameDirectorySelection;
	readonly beforeOpenFn?: () => Promise<void>;
}) => {
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			directory: {
				selectImportFileFn,
				importFn: vi.fn(),

				listFn: vi.fn(),
				readFn: vi.fn(),
				releaseResourcesFn: vi.fn(),
				removeFn: vi.fn(),
			},
		} satisfies Pick<TestRendererApi.Api, "directory">,
	});
	Object.defineProperty(window, "scrollTo", {
		configurable: true,
		value: vi.fn(),
	});

	selectorCase = {
		catalog,
		selection: directorySelection,
		storage: directoryStorage,
	};
	const registry = AtomRegistry.make({
		defaultIdleTTL: 400,
		scheduleTask,
	});
	registries.push(registry);
	registry.set(GameDirectoryCatalogOwnerAtom, catalog);

	const rootRoute = createRootRoute();
	const selectorRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/games",
		component: () =>
			createElement(
				RegistryContext.Provider,
				{
					value: registry,
				},
				createElement(SelectorFailureBoundary, null, createElement(YourGames, {})),
			),
	});
	const mainMenuRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/main-menu",
		component: () => createElement("p", null, "Main menu destination"),
	});
	const loadRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/enter-game/$packageId",
		beforeLoad: beforeOpenFn,
		params: {
			parse: (params) => EnterGameRoute.options.params?.parse?.(params) ?? params,
			stringify: (params) => EnterGameRoute.options.params?.stringify?.(params) ?? params,
		},
		component: () => createElement("p", null, "Load destination"),
	});
	const router = createRouter({
		defaultPendingMs: 60_000,
		defaultPendingMinMs: 0,
		routeTree: rootRoute.addChildren([
			selectorRoute,
			mainMenuRoute,
			loadRoute,
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/games",
			],
		}),
	});
	await router.load();

	const container = document.createElement("div");
	document.body.append(container);
	const caughtFn = vi.fn();
	const root = createRoot(container, {
		onCaughtError: caughtFn,
	});
	roots.push(root);
	await act(async () => {
		root.render(
			createElement(RouterProvider, {
				router,
			}),
		);
	});
	return {
		container,
		router,
		caughtFn,
	};
};
