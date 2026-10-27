import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Cause, Effect, Exit } from "effect";
import {
	act,
	Component,
	createElement,
	type PropsWithChildren,
	useMemo,
	useSyncExternalStore,
} from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import type { GameMenuNavigation } from "~/game-menu/type/GameMenuNavigation";
import { GameMenu as HostGameMenu } from "~/game-menu/ui/GameMenu";
import * as GameMenuDialogModule from "~/game-menu/ui/GameMenuDialog";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { RoutedGameMenu as GameMenu } from "~/game-menu/ui/RoutedGameMenu";
import type { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import type { GameSession } from "~/game-session/type/GameSession";
import type { Game } from "~/installed-game/type/Game";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { makeTestGameTransitionFieldsFx } from "~test/support/makeTestGameTransitionFieldsFx";
import { testGameRead } from "~test/support/testGameRead";
import { testGameRuntime } from "~test/support/testGameRuntime";
import { motionTestRuntime } from "~test/ui/support/motionReactMock";

vi.mock("motion/react", async () => import("~test/ui/support/motionReactMock"));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const fromPromiseFx = (run: () => Promise<void>) =>
	Effect.tryPromise({
		try: run,
		catch: (cause) => cause,
	});

const deferred = () => {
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
const sessions: GameSession[] = [];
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

const createGame = (
	flushSaveFx: Game["flushSaveFx"] = Effect.void,
	cheatEnabled = false,
): Game => ({
	diagnosticSessionId: crypto.randomUUID(),
	directory: {
		packageId: "package:menu",
		contentHash: "content:menu",
		title: "Menu game",
		version: "1.0",
		serakki: "1.0",
		projectRevision: 1,
		source: "user",
	},
	config: prepareGameConfigFn(testGameDirectoryConfig),
	saveKey: {
		packageId: "package:menu",
	},
	manualSaveFx: flushSaveFx,
	listSavesFx: Effect.succeed([]),
	prepareRestoreFx: () => Effect.succeed(Effect.void),
	disposeFx: Effect.void,
	disposeWithoutSaveFx: Effect.void,
	flushSaveFx,
	resources: [],
	getResourceUrlFn: () => "blob:test",
	...Effect.runSync(
		makeTestGameTransitionFieldsFx({
			...testGameRuntime,
			cheats: cheatEnabled ? gameSnapshots.enabled.cheats : gameSnapshots.disabled.cheats,
		}),
	),
	readFn: testGameRead,
	runFn: () => Promise.reject(new Error("Not used by this test.")),
	subscribeFn: () => () => undefined,
	subscribeEventsFn: () => () => undefined,
});

const createLiveGameFn = async (listSavesFx: Game["listSavesFx"]): Promise<Game> => {
	const game = createGame();
	const session = await createTestGameSession({
		config: game.config,
		tickIntervalMs: 60_000,
	});
	sessions.push(session);
	return {
		...game,
		...session,
		listSavesFx,
	};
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

const renderMenu = async ({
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
			onCloseFailedFn: () => () => undefined,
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
		path: "/desktop/game/$packageId",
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
		path: "/desktop/main-menu",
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
				"/desktop/game/package:menu/board",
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

const openMenu = async (container: ParentNode) => {
	await pressEscape();
	expect(container.querySelector('[data-phase="entering"]')).not.toBeNull();
	const completion = motionTestRuntime.completions.length - 1;
	await finishMotion(completion);
	expect(container.querySelector('[data-phase="open"]')).not.toBeNull();
};

const buttonByText = (container: ParentNode, text: string) => {
	const button = Array.from(container.querySelectorAll("button")).find(
		(candidate) => candidate.textContent?.trim() === text,
	);
	if (!(button instanceof HTMLButtonElement)) throw new Error(`Expected ${text}.`);
	return button;
};

describe("GameMenu", () => {
	it("keeps Settings and Cheats on the same Board and retires covered commands and card receipts", async () => {
		let actions: useGameMenuActions.Output | undefined;
		const Dialog = GameMenuDialogModule.GameMenuDialog;
		vi.spyOn(GameMenuDialogModule, "GameMenuDialog").mockImplementation((props) => {
			actions = props.actions;
			return createElement(Dialog, props);
		});
		const game = await createLiveGameFn(Effect.succeed([]));
		const saveFn = vi.fn();
		const { container, router } = await renderMenu({
			game: {
				...game,
				manualSaveFx: Effect.sync(saveFn),
			},
			cheatsAvailable: true,
		});
		const board = container.querySelector("#game-surface");
		const location = router.state.location.href;
		await openMenu(container);
		const trigger = buttonByText(container, "Settings");
		const covered = actions;
		if (covered === undefined) throw new Error("Missing menu actions.");
		await act(async () => trigger.click());
		const card = container.querySelector<HTMLElement>('[data-ui="GameMenuSettings"]');
		if (card === null || actions === undefined) throw new Error("Missing Settings card.");
		const oldBackFn = actions.closePanelFn;
		expect(router.state.location.href).toBe(location);
		expect(container.querySelector("#game-surface")).toBe(board);
		expect(container.querySelector('[data-phase="open"]')).not.toBeNull();
		const shortcuts = [
			"F5",
			"F9",
		].map(
			(key) =>
				new KeyboardEvent("keydown", {
					key,
					bubbles: true,
					cancelable: true,
				}),
		);
		await act(async () => {
			covered.requestSaveFn();
			covered.requestMainMenuFn();
			for (const event of shortcuts) card.dispatchEvent(event);
		});
		expect(shortcuts.every((event) => event.defaultPrevented)).toBe(true);
		expect(saveFn).not.toHaveBeenCalled();
		expect(router.state.location.href).toBe(location);
		await act(async () =>
			card.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		await vi.waitFor(() =>
			expect(container.querySelector('[data-ui="GameMenuSettings"]')).toBeNull(),
		);
		expect(container.querySelector('[data-phase="open"]')).not.toBeNull();
		expect(document.activeElement).toBe(trigger);
		await act(async () => trigger.click());
		await act(async () => {
			expect(oldBackFn()).toBe(false);
		});
		expect(container.querySelector('[data-ui="GameMenuSettings"]')).not.toBeNull();
		expect(router.state.location.href).toBe(location);
		expect(container.querySelector("#game-surface")).toBe(board);
		const secondSettingsBackFn = actions.closePanelFn;
		await act(async () => secondSettingsBackFn());
		const cheatsTrigger = buttonByText(container, "Cheats");
		await act(async () => cheatsTrigger.click());
		const cheatsCard = container.querySelector<HTMLElement>('[data-ui="GameMenuCheats"]');
		if (!cheatsCard) throw new Error("Missing Cheats card.");
		const oldCheatsBackFn = actions.closePanelFn;
		await act(async () => {
			expect(secondSettingsBackFn()).toBe(false);
			covered.requestSaveFn();
			covered.openSettingsFn();
			for (const key of [
				"F5",
				"F9",
			]) {
				const event = new KeyboardEvent("keydown", {
					key,
					bubbles: true,
					cancelable: true,
				});
				cheatsCard.dispatchEvent(event);
				expect(event.defaultPrevented).toBe(true);
			}
		});
		expect(saveFn).not.toHaveBeenCalled();
		expect(router.state.location.href).toBe(location);
		expect(container.querySelector("#game-surface")).toBe(board);
		expect(container.querySelector('[data-ui="GameMenu"]')?.hasAttribute("inert")).toBe(true);
		const back = cheatsCard.querySelector<HTMLButtonElement>('[data-action="close cheats"]');
		if (!back) throw new Error("Missing card Back.");
		await act(async () => back.click());
		expect(container.querySelector('[data-ui="GameMenuCheats"]')).toBeNull();
		expect(document.activeElement).toBe(cheatsTrigger);
		await act(async () => trigger.click());
		await act(async () => expect(oldCheatsBackFn()).toBe(false));
		expect(container.querySelector('[data-ui="GameMenuSettings"]')).not.toBeNull();
	});

	it("retires navigation admission on Game replacement without settling a successor's claim", async () => {
		const departed = deferred();
		const successor = deferred();
		const mainMenuFn = vi
			.fn<() => Promise<void>>()
			.mockImplementationOnce(() => departed.promise)
			.mockImplementationOnce(() => successor.promise);
		const { container, setGameFn } = await renderMenu({
			navigation: {
				mainMenuFn,
				loadFn: async () => undefined,
				hardResetFn: async () => undefined,
			},
		});
		await openMenu(container);
		await act(async () => buttonByText(container, "Main Menu").click());
		await act(async () => setGameFn(createGame()));
		expect(buttonByText(container, "Main Menu").disabled).toBe(false);
		await act(async () => buttonByText(container, "Main Menu").click());
		expect(mainMenuFn).toHaveBeenCalledTimes(2);
		await act(async () => {
			departed.resolve();
			await departed.promise;
		});
		expect(buttonByText(container, "Save").disabled).toBe(true);
		await act(async () => {
			successor.resolve();
			await successor.promise;
		});
		expect(buttonByText(container, "Save").disabled).toBe(false);
	});

	it("rejects retired handlers and the exact cancelled reset confirmation before UI rerenders", async () => {
		let actions: useGameMenuActions.Output | undefined;
		const Dialog = GameMenuDialogModule.GameMenuDialog;
		vi.spyOn(GameMenuDialogModule, "GameMenuDialog").mockImplementation((props) => {
			actions = props.actions;
			return createElement(Dialog, props);
		});
		const mainMenuFn = vi.fn(async () => undefined);
		const hardResetFn = vi.fn(async () => undefined);
		const saveFn = vi.fn();
		const { container, setGameFn } = await renderMenu({
			game: createGame(Effect.sync(saveFn)),
			navigation: {
				mainMenuFn,
				loadFn: async () => undefined,
				hardResetFn,
			},
		});
		await openMenu(container);
		if (actions === undefined) throw new Error("Expected menu actions.");
		const unconfirmedResetFn = actions.requestHardResetFn;
		await act(async () => buttonByText(container, "Start over").click());
		const cancelled = actions;
		await act(async () => {
			cancelled.setConfirmingResetFn(false);
			cancelled.requestHardResetFn();
			unconfirmedResetFn();
		});
		expect(hardResetFn).not.toHaveBeenCalled();
		await act(async () => buttonByText(container, "Start over").click());
		await act(async () => cancelled.requestHardResetFn());
		expect(hardResetFn).not.toHaveBeenCalled();
		const retired = actions;
		await act(async () => setGameFn(createGame()));
		await act(async () => {
			retired.requestHardResetFn();
			retired.requestMainMenuFn();
			retired.requestSaveFn();
		});
		expect(mainMenuFn).not.toHaveBeenCalled();
		expect(hardResetFn).not.toHaveBeenCalled();
		expect(saveFn).not.toHaveBeenCalled();
		expect(buttonByText(container, "Save").disabled).toBe(false);
	});

	it.each([
		[
			"mixed failure",
			Cause.combine(
				Cause.fail("Navigation rejected"),
				Cause.combine(Cause.die(new Error("Navigation defect")), Cause.interrupt(42)),
			),
			true,
		],
		[
			"interruption",
			Cause.interrupt(42),
			false,
		],
	] as const)(
		"raises the complete navigation %s Cause with the exact Game lifecycle",
		async (_name, cause, fatal) => {
			const game = await createLiveGameFn(Effect.succeed([]));
			const failStopFn = vi.spyOn(game, "failStopFn");
			const { container, caughtFn } = await renderMenu({
				game,
				navigation: {
					mainMenuFn: () => Promise.reject(cause),
					loadFn: async () => undefined,
					hardResetFn: async () => undefined,
				},
			});
			await openMenu(container);
			await act(async () => buttonByText(container, "Main Menu").click());
			expect(caughtFn).toHaveBeenCalledOnce();
			expect(caughtFn.mock.calls[0][0]).toBe(cause);
			if (fatal) expect(failStopFn).toHaveBeenCalledExactlyOnceWith("ui", cause);
			else expect(failStopFn).not.toHaveBeenCalled();
			expect(game.getFatalErrorFn()?.cause ?? null).toBe(fatal ? cause : null);
			expect(container.querySelector('[data-ui="GameSaveNotice"]')).toBeNull();
		},
	);

	it.each([
		Cause.combine(
			Cause.fail("Departed Game navigation failed"),
			Cause.die(new Error("Retired navigation defect")),
		),
	])(
		"does not publish a departed Game's late navigation failure %s into its replacement",
		async (failure) => {
			const gate = deferred();
			const original = createGame();
			const replacement = createGame();
			const originalFailStopFn = vi.spyOn(original, "failStopFn");
			const replacementFailStopFn = vi.spyOn(replacement, "failStopFn");
			const mainMenuFn = vi.fn(async () => {
				await gate.promise;
				throw failure;
			});
			const { container, setGameFn, caughtFn } = await renderMenu({
				game: original,
				navigation: {
					mainMenuFn,
					loadFn: async () => undefined,
					hardResetFn: async () => undefined,
				},
			});
			await openMenu(container);
			await act(async () => buttonByText(container, "Main Menu").click());
			expect(mainMenuFn).toHaveBeenCalledOnce();
			await act(async () => setGameFn(replacement));
			await act(async () => {
				gate.resolve();
				await mainMenuFn.mock.results[0]?.value.catch(() => undefined);
			});
			expect(container.textContent).not.toContain("Departed Game navigation failed");
			expect(caughtFn).not.toHaveBeenCalled();
			expect(originalFailStopFn).not.toHaveBeenCalled();
			expect(replacementFailStopFn).not.toHaveBeenCalled();
			expect(buttonByText(container, "Save").disabled).toBe(false);
		},
	);

	it("quick-saves with the menu closed and blocks repeated shortcuts and load until saving settles", async () => {
		const gate = deferred();
		const manual = vi.fn(() => gate.promise);
		const flush = vi.fn();
		const { container, router } = await renderMenu({
			game: {
				...createGame(),
				manualSaveFx: fromPromiseFx(manual),
				flushSaveFx: Effect.sync(flush),
			},
		});
		expect(container.querySelector('[data-ui="GameMenu"]')).toBeNull();
		const pressFn = (key: string) => {
			const event = new KeyboardEvent("keydown", {
				key,
				bubbles: true,
				cancelable: true,
			});
			window.dispatchEvent(event);
			return event;
		};
		await act(async () => {
			expect(pressFn("F5").defaultPrevented).toBe(true);
			pressFn("F5");
			pressFn("F9");
		});
		expect(manual).toHaveBeenCalledOnce();
		expect(flush).not.toHaveBeenCalled();
		expect(router.state.location.pathname).toBe("/desktop/game/package:menu/board");
		expect(container.querySelector('[data-ui="GameMenu"]')).toBeNull();
		await act(async () => {
			gate.resolve();
			await gate.promise;
		});
	});

	it.each([
		[
			"failure with interruption",
			Cause.combine(Cause.fail("failed"), Cause.interrupt()),
		],
	] as const)(
		"fail-stops the exact Game and raises the original %s Cause at mounted quick-load",
		async (_name, cause) => {
			const game = await createLiveGameFn(Effect.failCause(cause));
			const failStopFn = vi.spyOn(game, "failStopFn");
			const { container, router, caughtFn } = await renderMenu({
				game,
			});
			await act(async () =>
				window.dispatchEvent(
					new KeyboardEvent("keydown", {
						key: "F9",
						cancelable: true,
					}),
				),
			);
			expect(failStopFn).toHaveBeenCalledExactlyOnceWith("ui", cause);
			expect(game.getFatalErrorFn()?.cause).toBe(cause);
			expect(caughtFn).toHaveBeenCalledOnce();
			expect(caughtFn.mock.calls[0][0]).toBe(cause);
			expect(container.querySelector('[data-ui="GameSaveNotice"]')).toBeNull();
			expect(router.state.location.pathname).toBe("/desktop/game/package:menu/board");
			const exit = await Effect.runPromiseExit(game.runFx(Effect.succeed("running")));
			expect(Exit.isFailure(exit)).toBe(true);
		},
	);

	it("preserves a pure quick-load interruption as lifecycle without fail-stop or recoverable notice", async () => {
		const cause = Cause.interrupt();
		const game = await createLiveGameFn(Effect.failCause(cause));
		const failStopFn = vi.spyOn(game, "failStopFn");
		const { container, router, caughtFn } = await renderMenu({
			game,
		});
		await act(async () =>
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "F9",
					cancelable: true,
				}),
			),
		);
		expect(caughtFn).toHaveBeenCalledOnce();
		expect(caughtFn.mock.calls[0][0]).toBe(cause);
		expect(failStopFn).not.toHaveBeenCalled();
		expect(game.getFatalErrorFn()).toBeNull();
		expect(container.querySelector('[data-ui="GameSaveNotice"]')).toBeNull();
		expect(router.state.location.pathname).toBe("/desktop/game/package:menu/board");
	});

	it("recovers a picker read failure and presents a rejected load without retiring its Game", async () => {
		let renderedGame: Game | undefined;
		const Dialog = GameMenuDialogModule.GameMenuDialog;
		vi.spyOn(GameMenuDialogModule, "GameMenuDialog").mockImplementation((props) => {
			renderedGame = props.game;
			return createElement(Dialog, props);
		});
		let reads = 0;
		const game = await createLiveGameFn(
			Effect.suspend(() =>
				++reads === 1
					? Effect.fail(new Error("Save storage unavailable"))
					: Effect.succeed([
							{
								slot: "manual" as const,
								savedAt: 1_700_000_000_000,
							},
						]),
			),
		);
		const rejection = new Error("Pinned save is corrupt");
		const loadFn = vi.fn(() => Promise.reject(Cause.fail(rejection)));
		const { container, caughtFn } = await renderMenu({
			game,
			navigation: {
				mainMenuFn: async () => undefined,
				hardResetFn: async () => undefined,
				loadFn,
			},
		});
		await openMenu(container);
		const originalGame = renderedGame;
		expect(originalGame).toBeDefined();
		await act(async () => buttonByText(container, "Load").click());
		await act(async () => buttonByText(container, "Try again").click());
		await vi.waitFor(() =>
			expect(
				container.querySelector<HTMLButtonElement>('[data-action="load manual save"]')
					?.disabled,
			).toBe(false),
		);
		expect(reads).toBe(2);
		const picker = container.querySelector('[data-ui="GameSaveMenu"]');
		const manual = picker?.querySelector<HTMLButtonElement>('[data-action="load manual save"]');
		if (manual === null || manual === undefined) throw new Error("Missing Manual save.");
		await act(async () => manual.click());
		const status = picker?.querySelector('[data-ui="GameSaveStatus"]');
		await vi.waitFor(() => expect(status?.textContent).toContain(rejection.message));
		expect(status?.closest("[hidden]")).toBeNull();
		expect(container.querySelector('[data-ui="GameSaveMenu"]')).toBe(picker);
		expect(renderedGame).toBe(originalGame);
		expect(loadFn).toHaveBeenCalledExactlyOnceWith("manual");
		expect(caughtFn).not.toHaveBeenCalled();
		expect(game.getFatalErrorFn()).toBeNull();
		expect(await Effect.runPromise(game.runFx(Effect.succeed("running")))).toBe("running");
		await act(async () => buttonByText(container, "Back to menu").click());
		expect(container.querySelector('[data-ui="GameSaveMenu"]')).toBeNull();
		const menuStatus = container.querySelector('[data-ui="GameMenuStatus"]');
		expect(menuStatus?.textContent).toContain(rejection.message);
		expect(menuStatus?.closest("[hidden]")).toBeNull();
	});

	it.each([
		[
			"failure with interruption",
			Cause.combine(Cause.fail("failed"), Cause.interrupt()),
			true,
		],
		[
			"pure interruption",
			Cause.interrupt(),
			false,
		],
	] as const)(
		"raises the original %s Cause in the mounted save picker with exact lifecycle handling",
		async (_name, cause, fatal) => {
			const game = await createLiveGameFn(Effect.failCause(cause));
			const failStopFn = vi.spyOn(game, "failStopFn");
			const { container, caughtFn } = await renderMenu({
				game,
			});
			await openMenu(container);
			await act(async () => buttonByText(container, "Load").click());
			expect(caughtFn).toHaveBeenCalledOnce();
			expect(caughtFn.mock.calls[0][0]).toBe(cause);
			expect(document.querySelector('[data-ui="GameSaveMenu"]')).toBeNull();
			if (fatal) {
				expect(failStopFn).toHaveBeenCalledExactlyOnceWith("ui", cause);
				expect(game.getFatalErrorFn()?.cause).toBe(cause);
				expect(Exit.isFailure(await Effect.runPromiseExit(game.runFx(Effect.void)))).toBe(
					true,
				);
			} else {
				expect(failStopFn).not.toHaveBeenCalled();
				expect(game.getFatalErrorFn()).toBeNull();
			}
		},
	);

	it.each([
		[
			"reopen",
			false,
		],
		[
			"close",
			true,
		],
		[
			"replace Game",
			true,
		],
	] as const)(
		"suppresses a stale save picker defect after %s (uninterruptible: %s)",
		async (retirement, uninterruptible) => {
			const gate = deferred();
			const cause = Cause.die(new Error("Stale picker lookup"));
			let reads = 0;
			let interrupted = false;
			const available = [
				{
					slot: "manual" as const,
					savedAt: 1_700_000_000_000,
				},
			];
			const game = await createLiveGameFn(
				Effect.suspend(() => {
					reads += 1;
					return reads === 1
						? Effect.promise(() => gate.promise).pipe(
								Effect.andThen(Effect.failCause(cause)),
								(effect) =>
									uninterruptible ? Effect.uninterruptible(effect) : effect,
								Effect.onInterrupt(() =>
									Effect.sync(() => {
										interrupted = true;
									}),
								),
							)
						: Effect.succeed(available);
				}),
			);
			const nextGame = await createLiveGameFn(Effect.succeed(available));
			const { container, caughtFn, setGameFn } = await renderMenu({
				game,
			});
			await openMenu(container);
			await act(async () => buttonByText(container, "Load").click());
			if (retirement === "replace Game") await act(async () => setGameFn(nextGame));
			else {
				await act(async () => buttonByText(container, "Back to menu").click());
				if (retirement === "reopen")
					await act(async () => buttonByText(container, "Load").click());
			}
			expect(interrupted).toBe(!uninterruptible);
			await act(async () => {
				gate.resolve();
				await gate.promise;
			});
			expect(interrupted).toBe(true);
			expect(caughtFn).not.toHaveBeenCalled();
			expect(game.getFatalErrorFn()).toBeNull();
			expect(nextGame.getFatalErrorFn()).toBeNull();
			const picker = document.querySelector('[data-ui="GameSaveMenu"]');
			if (retirement === "close") expect(picker).toBeNull();
			else expect(picker?.querySelector("button")?.disabled).toBe(false);
		},
	);

	it("does not navigate after an in-flight save lookup outlives its menu owner", async () => {
		const gate = deferred();
		const readSavesFn = vi.fn(async () => {
			await gate.promise;
			return [
				{
					slot: "manual" as const,
					savedAt: 1_700_000_000_000,
				},
			];
		});
		const { router, setMenuMounted } = await renderMenu({
			game: {
				...createGame(),
				listSavesFx: Effect.promise(readSavesFn),
			},
		});
		await act(async () => {
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "F9",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		await vi.waitFor(() => expect(readSavesFn).toHaveBeenCalledOnce());
		await act(async () => setMenuMounted(false));
		await act(async () => {
			gate.resolve();
			await gate.promise;
		});
		expect(router.state.location.pathname).toBe("/desktop/game/package:menu/board");
		expect(router.state.location.search).toEqual({});
	});

	it("returns to the paused menu, preserves save shortcuts and loads only an available exact card", async () => {
		const manualSaveFn = vi.fn();
		const game = {
			...createGame(),
			manualSaveFx: Effect.sync(manualSaveFn),
			listSavesFx: Effect.succeed([
				{
					slot: "manual" as const,
					savedAt: 1_700_000_000_000,
				},
				{
					slot: "5-min" as const,
					savedAt: null,
				},
			]),
		};
		const { container, router } = await renderMenu({
			game,
		});
		await openMenu(container);
		const trigger = buttonByText(container, "Load");
		await act(async () => trigger.click());
		await act(async () =>
			buttonByText(container, "Back to menu").dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		expect(document.querySelector('[data-ui="GameSaveMenu"]')).toBeNull();
		expect(container.querySelector('[data-phase="open"]')).not.toBeNull();
		expect(document.activeElement).toBe(trigger);
		await act(async () => trigger.click());
		const saveKey = new KeyboardEvent("keydown", {
			key: "F5",
			bubbles: true,
			cancelable: true,
		});
		await act(async () => document.activeElement?.dispatchEvent(saveKey));
		expect(saveKey.defaultPrevented).toBe(true);
		expect(manualSaveFn).toHaveBeenCalledOnce();
		await vi.waitFor(() => expect(trigger.disabled).toBe(false));
		await act(async () => trigger.click());
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="GameSaveMenu"]')).not.toBeNull(),
		);
		const manual = container.querySelector<HTMLButtonElement>(
			'[data-action="load manual save"]',
		);
		const current = container.querySelector<HTMLButtonElement>(
			'[data-action="load current save"]',
		);
		await vi.waitFor(() => expect(manual?.disabled).toBe(false));
		expect(current?.disabled).toBe(true);
		await act(async () => manual!.click());
		await vi.waitFor(() =>
			expect(router.state.location.pathname).toBe("/desktop/game/package%3Amenu/action/load"),
		);
		expect(router.state.location.search).toEqual({
			slot: "manual",
		});
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
