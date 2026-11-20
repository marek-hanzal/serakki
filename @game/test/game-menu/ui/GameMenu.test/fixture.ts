// long-file: 383 lines; one GameMenu render harness: router tree, mount and Game-replacement switch, lifecycle stubs and menu helpers share one render lifetime.
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect } from "effect";
import {
	act,
	Component,
	createElement,
	type PropsWithChildren,
	useMemo,
	useSyncExternalStore,
} from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import type { GameMenuNavigation } from "~/game-menu/type/GameMenuNavigation";
import { GameMenu as HostGameMenu } from "~/game-menu/ui/GameMenu";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { RoutedGameMenu as GameMenu } from "~/game-menu/ui/RoutedGameMenu";
import type { Game } from "~/installed-game/type/Game";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { createInstalledGameFixture } from "~test/installed-game/support/createInstalledGameFixture";
import { motionTestRuntime } from "~test/primitive/support/motionReactMock";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

export const deferred = () => {
	let resolve!: () => void;
	const promise = new Promise<void>((nextResolve) => {
		resolve = nextResolve;
	});
	return {
		promise,
		resolve,
	};
};

const roots: Array<ReturnType<typeof createRoot>> = [];
const sessions: Game[] = [];
const viewTransitionStartPhases: Array<string | null> = [];

class MenuFailureBoundary extends Component<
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

const gameSnapshots = {
	disabled: {
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
	},
	enabled: {
		cheats: {
			enabled: true,
			everEnabled: true,
			speedUpGameplay: false,
		},
	},
} as const;

export const createGame = (
	manualSaveFx: Game["manualSaveFx"] = Effect.void,
	cheatEnabled = false,
): Game => {
	const fixture = createInstalledGameFixture({
		manualSaveFx,
		directory: {
			packageId: "package:menu",
			contentHash: "content:menu",
			title: "Menu game",
			version: "1.0",
			serakki: "1.0",
			source: "user",
		},
		saveKey: {
			packageId: "package:menu",
		},
	});
	fixture.publishStatusFn({
		...fixture.game.getStatusFn(),
		cheats: cheatEnabled ? gameSnapshots.enabled.cheats : gameSnapshots.disabled.cheats,
	});
	return fixture.game;
};
export const createLiveGameFn = async (listSavesFx: Game["listSavesFx"]): Promise<Game> => {
	const game = {
		...createGame(),
		listSavesFx,
	};
	sessions.push(game);
	return game;
};

beforeEach(() => {
	motionTestRuntime.reset();
	motionTestRuntime.autoComplete = false;
	viewTransitionStartPhases.splice(0);
	Object.defineProperty(window, "scrollTo", {
		configurable: true,
		value: vi.fn(),
	});
	Object.defineProperty(document, "getAnimations", {
		configurable: true,
		value: vi.fn(() => []),
	});
	Object.defineProperty(document, "startViewTransition", {
		configurable: true,
		value: vi.fn((options: unknown) => {
			viewTransitionStartPhases.push(
				document.querySelector<HTMLElement>('[data-ui="GameMenu"]')?.parentElement?.dataset
					.phase ?? null,
			);
			if (
				typeof options !== "function" &&
				(typeof options !== "object" || options === null)
			) {
				throw new Error("Expected a view transition update callback.");
			}
			const update = typeof options === "function" ? options : Reflect.get(options, "update");
			if (typeof update !== "function") throw new Error("Expected update function.");
			const updateCallbackDone = Promise.resolve().then(() => update());
			return {
				finished: updateCallbackDone,
				ready: Promise.resolve(),
				skipTransition: vi.fn(),
				updateCallbackDone,
			};
		}),
	});
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const session of sessions.splice(0)) await Effect.runPromise(session.disposeWithoutSaveFx);
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

export const renderMenu = async ({
	game = createGame(),
	cheatsAvailable = false,
	requestClose = vi.fn(() => new Promise<void>(() => undefined)),
	navigation,
}: {
	readonly game?: Game;
	readonly cheatsAvailable?: boolean;
	readonly requestClose?: () => Promise<void>;
	readonly navigation?: GameMenuNavigation;
} = {}) => {
	const container = document.createElement("div");
	document.body.append(container);
	RendererAtomRegistry.set(CheatAvailabilityAtom, cheatsAvailable);
	RendererAtomRegistry.set(
		RendererLifecycleOwnerAtom,
		RendererRuntime.runSync(RendererLifecycle),
	);
	vi.stubGlobal("serakki", {
		lifecycle: {
			forceCloseFn: () => undefined,
			requestCloseFn: requestClose,
			waitUntilVisibleFn: () => Promise.resolve(performance.now()),
		},
	});
	let menuSnapshot = {
		mounted: true,
		game,
	};
	const menuMountListeners = new Set<() => void>();
	const setMenuMounted = (mounted: boolean) => {
		if (menuSnapshot.mounted === mounted) return;
		menuSnapshot = {
			...menuSnapshot,
			mounted,
		};
		for (const listener of Array.from(menuMountListeners)) listener();
	};
	const setGameFn = (nextGame: Game) => {
		menuSnapshot = {
			...menuSnapshot,
			game: nextGame,
		};
		for (const listener of Array.from(menuMountListeners)) listener();
	};
	const GameMenuMount = () => {
		const snapshot = useSyncExternalStore(
			(listener) => {
				menuMountListeners.add(listener);
				return () => menuMountListeners.delete(listener);
			},
			() => menuSnapshot,
			() => menuSnapshot,
		);
		const engine = useMemo(
			() => Effect.runSync(createGameEngineResourceFx(snapshot.game)).game,
			[
				snapshot.game,
			],
		);
		return snapshot.mounted
			? createElement(
					MenuFailureBoundary,
					null,
					navigation === undefined
						? createElement(GameMenu, {
								game: engine,
							})
						: createElement(HostGameMenu, {
								game: engine,
								navigation,
							}),
				)
			: null;
	};
	const GamePage = () =>
		createElement(
			RegistryContext.Provider,
			{
				value: RendererAtomRegistry,
			},
			createElement(
				GameMenuProvider,
				null,
				createElement(
					"button",
					{
						type: "button",
						id: "game-surface",
					},
					"Game surface",
				),
				createElement(GameMenuMount),
			),
		);
	const rootRoute = createRootRoute({
		component: Outlet,
	});
	const gameRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/game/$packageId",
		component: Outlet,
	});
	const boardRoute = createRoute({
		getParentRoute: () => gameRoute,
		path: "/board",
		component: GamePage,
	});
	const resetRoute = createRoute({
		getParentRoute: () => gameRoute,
		path: "/action/reset",
		component: () => createElement("div", null, "Reset action"),
	});
	const loadRoute = createRoute({
		getParentRoute: () => gameRoute,
		path: "/action/load",
		validateSearch: (search: Record<string, unknown>) => search,
		component: () => createElement("div", null, "Load action"),
	});
	const leaveRoute = createRoute({
		getParentRoute: () => gameRoute,
		path: "/action/leave",
		validateSearch: (search: Record<string, unknown>) => search,
		component: () => createElement("div", null, "Leave action"),
	});
	const mainMenuRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/main-menu",
		component: () => createElement("div", null, "Main menu"),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			gameRoute.addChildren([
				boardRoute,
				resetRoute,
				leaveRoute,
				loadRoute,
			]),
			mainMenuRoute,
		]),
		defaultViewTransition: true,
		history: createMemoryHistory({
			initialEntries: [
				"/game/package:menu/board",
			],
		}),
	});
	await router.load();
	const caughtFn = vi.fn();
	const root = createRoot(container, {
		onCaughtError: caughtFn,
	});
	roots.push(root);
	await act(async () => {
		root.render(
			navigation === undefined
				? createElement(RouterProvider, {
						router,
					})
				: createElement(GamePage),
		);
	});
	return {
		container,
		router,
		setMenuMounted,
		setGameFn,
		caughtFn,
	};
};

const pressEscape = async () => {
	await act(async () => {
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true,
			}),
		);
	});
};

const finishMotion = async (...indexes: ReadonlyArray<number>) => {
	await act(async () => {
		motionTestRuntime.finish(...indexes);
		await Promise.resolve();
	});
};

export const openMenu = async (container: ParentNode) => {
	await pressEscape();
	expect(container.querySelector('[data-phase="entering"]')).not.toBeNull();
	const completion = motionTestRuntime.completions.length - 1;
	await finishMotion(completion);
	expect(container.querySelector('[data-phase="open"]')).not.toBeNull();
};

export const buttonByText = (container: ParentNode, text: string) => {
	const button = Array.from(container.querySelectorAll("button")).find(
		(candidate) => candidate.textContent?.trim() === text,
	);
	if (!(button instanceof HTMLButtonElement)) throw new Error(`Expected ${text}.`);
	return button;
};

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
