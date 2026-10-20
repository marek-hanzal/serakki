import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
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
import { act, Component, createElement, type PropsWithChildren, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi, beforeAll, afterAll } from "vitest";

import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import type { Game } from "~/installed-game/type/Game";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RoutedGameMenu as GameMenu } from "~/game-menu/ui/RoutedGameMenu";
import { GameMenu as HostGameMenu } from "~/game-menu/ui/GameMenu";
import type { GameMenuNavigation } from "~/game-menu/type/GameMenuNavigation";
import * as GameMenuDialogModule from "~/game-menu/ui/GameMenuDialog";
import type { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { makeTestGameTransitionFieldsFx } from "~test/support/makeTestGameTransitionFieldsFx";
import { motionTestRuntime } from "~test/ui/support/motionReactMock";
import { testGameRead } from "~test/support/testGameRead";
import { testGameRuntime } from "~test/support/testGameRuntime";
import { createTestGameSession } from "~test/support/createTestGameSession";
import type { GameSession } from "~/game-session/type/GameSession";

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
		runtime: "mini" as const,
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
		return snapshot.mounted
			? createElement(
					MenuFailureBoundary,
					null,
					navigation === undefined
						? createElement(GameMenu, {
								game: snapshot.game,
							})
						: createElement(HostGameMenu, {
								game: snapshot.game,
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
	const cheatsRoute = createRoute({
		getParentRoute: () => gameRoute,
		path: "/cheats",
		component: () => createElement("div", null, "Cheats"),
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
	const settingsRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/settings",
		component: () => createElement("div", null, "Settings"),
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
				cheatsRoute,
				resetRoute,
				leaveRoute,
				loadRoute,
			]),
			settingsRoute,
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

const pressQuickActionFn = async (key: "F5" | "F9") => {
	await act(async () => {
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key,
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

	it("releases navigation admission on unmount while accepted host work still settles", async () => {
		const gate = deferred();
		const settledFn = vi.fn();
		const mainMenuFn = vi.fn(async () => {
			await gate.promise;
			settledFn();
		});
		const { container, setMenuMounted } = await renderMenu({
			navigation: {
				mainMenuFn,
				loadFn: async () => undefined,
				hardResetFn: async () => undefined,
			},
		});
		await openMenu(container);
		await act(async () => buttonByText(container, "Main Menu").click());
		await act(async () => setMenuMounted(false));
		await act(async () => setMenuMounted(true));
		expect(buttonByText(container, "Save").disabled).toBe(false);
		expect(settledFn).not.toHaveBeenCalled();
		await act(async () => {
			gate.resolve();
			await gate.promise;
		});
		expect(settledFn).toHaveBeenCalledOnce();
	});

	it("retires Start over confirmation across Game replacement and a completed menu close", async () => {
		const original = createGame();
		const { container, setGameFn } = await renderMenu({
			game: original,
		});
		await openMenu(container);
		await act(async () => buttonByText(container, "Start over").click());
		expect(container.textContent).toContain("will be permanently lost");
		await act(async () => setGameFn(createGame()));
		expect(container.textContent).not.toContain("will be permanently lost");
		await act(async () => setGameFn(original));
		expect(container.textContent).not.toContain("will be permanently lost");
		await act(async () => buttonByText(container, "Start over").click());
		await pressEscape();
		await finishMotion(motionTestRuntime.completions.length - 1);
		await openMenu(container);
		expect(container.textContent).not.toContain("will be permanently lost");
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

	it("settles admission and reports a synchronously thrown host navigation failure", async () => {
		const mainMenuFn = vi.fn((): Promise<void> => {
			throw new Error("Host rejected navigation synchronously");
		});
		const { container } = await renderMenu({
			navigation: {
				mainMenuFn,
				loadFn: async () => undefined,
				hardResetFn: async () => undefined,
			},
		});
		await openMenu(container);
		await act(async () => buttonByText(container, "Main Menu").click());
		expect(container.textContent).toContain(
			"Navigation failed: Host rejected navigation synchronously",
		);
		expect(buttonByText(container, "Save").disabled).toBe(false);
	});

	it("keeps one typed navigation Cause recoverable and settles its admission", async () => {
		const game = await createLiveGameFn(Effect.succeed([]));
		const failStopFn = vi.spyOn(game, "failStopFn");
		const { container, caughtFn } = await renderMenu({
			game,
			navigation: {
				mainMenuFn: () => Promise.reject(Cause.fail(new Error("Game operation rejected"))),
				loadFn: async () => undefined,
				hardResetFn: async () => undefined,
			},
		});
		await openMenu(container);
		await act(async () => buttonByText(container, "Main Menu").click());
		expect(container.textContent).toContain("Navigation failed: Game operation rejected");
		expect(buttonByText(container, "Save").disabled).toBe(false);
		expect(caughtFn).not.toHaveBeenCalled();
		expect(failStopFn).not.toHaveBeenCalled();
	});

	it.each([
		[
			"defect",
			Cause.die(new Error("Navigation defect")),
			true,
		],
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

	it("does not renew the displayed save failure while a later quick-load waits or settles", async () => {
		const lookupGate = deferred();
		const readSavesFn = vi.fn(() => lookupGate.promise);
		const saveFn = vi.fn();
		const { container } = await renderMenu({
			game: {
				...createGame(
					Effect.sync(saveFn).pipe(
						Effect.andThen(Effect.fail(new Error("Manual write rejected"))),
					),
				),
				listSavesFx: Effect.promise(readSavesFn).pipe(
					Effect.andThen(Effect.fail(new Error("Later read rejected"))),
				),
			},
		});
		vi.useFakeTimers();
		try {
			const noticeFn = () => container.querySelector('[data-ui="GameSaveNotice"]');
			await pressQuickActionFn("F5");
			expect(noticeFn()?.textContent).toContain("Manual write rejected");
			await act(async () => vi.advanceTimersByTimeAsync(3000));
			await pressQuickActionFn("F9");
			expect(readSavesFn).toHaveBeenCalledOnce();
			expect(noticeFn()?.textContent).toContain("Manual write rejected");
			await act(async () => vi.advanceTimersByTimeAsync(1000));
			expect(noticeFn()).toBeNull();
			await pressQuickActionFn("F5");
			expect(saveFn).toHaveBeenCalledOnce();
			await act(async () => {
				lookupGate.resolve();
				await lookupGate.promise;
			});
			expect(noticeFn()).toBeNull();
			await openMenu(container);
			expect(container.textContent).toContain("Manual write rejected");
			expect(buttonByText(container, "Save").disabled).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});

	it.each([
		[
			"save",
			"F5",
			"Saved.",
		],
		[
			"quick-load failure",
			"F9",
			"Save storage unavailable",
		],
	] as const)(
		"restarts the notice lifetime for an identical synchronous %s result",
		async (_name, key, message) => {
			const saveFn = vi.fn();
			const game = {
				...createGame(Effect.sync(saveFn)),
				listSavesFx: Effect.fail(new Error("Save storage unavailable")),
			};
			const { container } = await renderMenu({
				game,
			});
			vi.useFakeTimers();
			try {
				const noticeFn = () => container.querySelector('[data-ui="GameSaveNotice"]');
				await pressQuickActionFn(key);
				expect(noticeFn()?.textContent).toContain(message);
				await act(async () => vi.advanceTimersByTimeAsync(3000));
				await pressQuickActionFn(key);
				expect(noticeFn()?.textContent).toContain(message);
				if (key === "F5") expect(saveFn).toHaveBeenCalledTimes(2);
				await act(async () => vi.advanceTimersByTimeAsync(1000));
				expect(noticeFn()?.textContent).toContain(message);
				await act(async () => vi.advanceTimersByTimeAsync(2999));
				expect(noticeFn()?.textContent).toContain(message);
				await act(async () => vi.advanceTimersByTimeAsync(1));
				expect(noticeFn()).toBeNull();
			} finally {
				vi.useRealTimers();
			}
		},
	);

	it("keeps a newer save pending through the old notice deadline and starts expiry at settlement", async () => {
		const gate = deferred();
		const saveFn = vi
			.fn(() => fromPromiseFx(() => gate.promise))
			.mockReturnValueOnce(Effect.void);
		const { container } = await renderMenu({
			game: createGame(Effect.suspend(saveFn)),
		});
		vi.useFakeTimers();
		try {
			const noticeFn = () => container.querySelector('[data-ui="GameSaveNotice"]');
			await pressQuickActionFn("F5");
			expect(noticeFn()?.textContent).toBe("Saved.");
			await act(async () => vi.advanceTimersByTimeAsync(3000));
			await pressQuickActionFn("F5");
			await act(async () => vi.advanceTimersByTimeAsync(6000));
			expect(noticeFn()?.textContent).toBe("Saving…");
			await pressQuickActionFn("F5");
			expect(saveFn).toHaveBeenCalledTimes(2);
			await act(async () => {
				gate.resolve();
				await gate.promise;
			});
			expect(noticeFn()?.textContent).toBe("Saved.");
			await act(async () => vi.advanceTimersByTimeAsync(3999));
			expect(noticeFn()?.textContent).toBe("Saved.");
			await act(async () => vi.advanceTimersByTimeAsync(1));
			expect(noticeFn()).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it.each([
		new Error("Departed Game navigation failed"),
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

	it("joins host navigation before admitting another menu action without a router", async () => {
		const gate = deferred();
		const mainMenuFn = vi.fn(() => gate.promise);
		const saveFn = vi.fn();
		const { container } = await renderMenu({
			game: createGame(Effect.sync(saveFn)),
			navigation: {
				mainMenuFn,
				loadFn: async () => undefined,
				hardResetFn: async () => undefined,
			},
		});
		await openMenu(container);
		await act(async () => {
			buttonByText(container, "Main Menu").click();
			buttonByText(container, "Main Menu").click();
			buttonByText(container, "Save").click();
		});
		expect(mainMenuFn).toHaveBeenCalledOnce();
		expect(saveFn).not.toHaveBeenCalled();
		expect(buttonByText(container, "Return to game").disabled).toBe(true);
		await act(async () => {
			gate.resolve();
			await gate.promise;
		});
		expect(buttonByText(container, "Return to game").disabled).toBe(false);
	});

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
		const pressFn = (key: string, options: KeyboardEventInit = {}) => {
			const event = new KeyboardEvent("keydown", {
				key,
				bubbles: true,
				cancelable: true,
				...options,
			});
			window.dispatchEvent(event);
			return event;
		};
		await act(async () => {
			pressFn("F5", {
				repeat: true,
			});
			pressFn("F5", {
				ctrlKey: true,
			});
			pressFn("F5", {
				metaKey: true,
			});
		});
		expect(manual).not.toHaveBeenCalled();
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
		await vi.waitFor(() => expect(container.textContent).toContain("Saved."));
	});

	it("quick-loads the manual slot while the menu is closed", async () => {
		const { container, router } = await renderMenu({
			game: {
				...createGame(),
				listSavesFx: Effect.succeed([
					{
						slot: "manual",
						savedAt: 1_700_000_000_000,
					},
				]),
			},
		});
		expect(container.querySelector('[data-ui="GameMenu"]')).toBeNull();
		await act(async () => {
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "F9",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		await vi.waitFor(() =>
			expect(router.state.location.pathname).toBe("/desktop/game/package%3Amenu/action/load"),
		);
		expect(router.state.location.search).toEqual({
			slot: "manual",
		});
	});

	it("recovers from an absent manual save through quick-save while keeping the exact Game running", async () => {
		const readSavesFn = vi.fn(() => []);
		const game = await createLiveGameFn(Effect.sync(readSavesFn));
		const { container, router } = await renderMenu({
			game,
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
		await act(async () => {
			await Promise.resolve();
		});
		expect(container.querySelector('[data-ui="GameSaveNotice"]')?.textContent).toContain(
			"Manual save is unavailable.",
		);
		expect(router.state.location.pathname).toBe("/desktop/game/package:menu/board");
		expect(container.querySelector('[data-ui="GameMenu"]')).toBeNull();
		expect(game.getFatalErrorFn()).toBeNull();
		expect(await Effect.runPromise(game.runFx(Effect.succeed("running")))).toBe("running");
		await pressQuickActionFn("F5");
		expect(container.querySelector('[data-ui="GameSaveNotice"]')?.textContent).toBe("Saved.");
		expect(container.textContent).not.toContain("Manual save is unavailable.");
		expect(router.state.location.pathname).toBe("/desktop/game/package:menu/board");
	});

	it("keeps a sole typed save lookup failure recoverable at the mounted quick-load action", async () => {
		const game = await createLiveGameFn(Effect.fail(new Error("Save storage unavailable")));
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
		expect(container.querySelector('[data-ui="GameSaveNotice"]')?.textContent).toContain(
			"Save storage unavailable",
		);
		expect(caughtFn).not.toHaveBeenCalled();
		expect(game.getFatalErrorFn()).toBeNull();
		expect(router.state.location.pathname).toBe("/desktop/game/package:menu/board");
		expect(await Effect.runPromise(game.runFx(Effect.succeed("running")))).toBe("running");
	});

	it.each([
		[
			"defect",
			Cause.die(new Error("Save lookup defect")),
		],
		[
			"composite failures",
			Cause.combine(Cause.fail("first"), Cause.fail("second")),
		],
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

	it("keeps a sole typed lookup failure recoverable in the mounted save picker", async () => {
		const game = await createLiveGameFn(Effect.fail(new Error("Save storage unavailable")));
		const { container, caughtFn } = await renderMenu({
			game,
		});
		await openMenu(container);
		await act(async () => buttonByText(container, "Load").click());
		expect(document.querySelector('[data-ui="GameSaveMenu"]')?.textContent).toContain(
			"Save storage unavailable",
		);
		expect(caughtFn).not.toHaveBeenCalled();
		expect(game.getFatalErrorFn()).toBeNull();
		expect(await Effect.runPromise(game.runFx(Effect.succeed("running")))).toBe("running");
	});

	it("reads local save availability while the browser is offline", async () => {
		const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
		const readSavesFn = vi.fn(() => [
			{
				slot: "manual" as const,
				savedAt: 1_700_000_000_000,
			},
		]);
		try {
			const { container } = await renderMenu({
				game: {
					...createGame(),
					listSavesFx: Effect.sync(readSavesFn),
				},
			});
			window.dispatchEvent(new Event("offline"));
			await openMenu(container);
			await act(async () => buttonByText(container, "Load").click());
			expect(readSavesFn).toHaveBeenCalledOnce();
			expect(
				document.querySelector<HTMLButtonElement>('[data-ui="GameSaveMenu"] button')
					?.disabled,
			).toBe(false);
		} finally {
			online.mockRestore();
			window.dispatchEvent(new Event("online"));
		}
	});

	it("retires the open picker on explicit Save and reads fresh availability when reopened", async () => {
		let savedAt: number | null = null;
		const readSavesFn = vi.fn(() => [
			{
				slot: "manual" as const,
				savedAt,
			},
		]);
		const game = {
			...createGame(),
			listSavesFx: Effect.sync(readSavesFn),
			manualSaveFx: Effect.sync(() => {
				savedAt = 1_700_000_000_000;
			}),
		};
		const { container } = await renderMenu({
			game,
		});
		await openMenu(container);
		await act(async () => buttonByText(container, "Load").click());
		expect(
			document.querySelector<HTMLButtonElement>('[data-ui="GameSaveMenu"] button')?.disabled,
		).toBe(true);
		await act(async () => buttonByText(container, "Save").click());
		await vi.waitFor(() => expect(container.textContent).toContain("Saved."));
		expect(document.querySelector('[data-ui="GameSaveMenu"]')).toBeNull();
		await act(async () => buttonByText(container, "Load").click());
		expect(
			document.querySelector<HTMLButtonElement>('[data-ui="GameSaveMenu"] button')?.disabled,
		).toBe(false);
		expect(readSavesFn).toHaveBeenCalledTimes(2);
	});

	it.each([
		[
			"defect",
			Cause.die(new Error("Save picker defect")),
			true,
		],
		[
			"composite failures",
			Cause.combine(Cause.fail("first"), Cause.fail("second")),
			true,
		],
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
			"close",
			false,
		],
		[
			"reopen",
			false,
		],
		[
			"replace Game",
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
				await act(async () => buttonByText(container, "Load").click());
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

	it("does not revive earlier slot availability when the same Game returns during a fresh read", async () => {
		const freshRead = deferred();
		let reads = 0;
		const game = await createLiveGameFn(
			Effect.suspend(() => {
				reads += 1;
				return reads === 1
					? Effect.succeed([
							{
								slot: "manual" as const,
								savedAt: 1_700_000_000_000,
							},
						])
					: Effect.promise(() => freshRead.promise).pipe(Effect.as([]));
			}),
		);
		const nextGame = await createLiveGameFn(Effect.never);
		const { container, setGameFn } = await renderMenu({
			game,
		});
		await openMenu(container);
		await act(async () => buttonByText(container, "Load").click());
		expect(
			document.querySelector<HTMLButtonElement>('[data-ui="GameSaveMenu"] button')?.disabled,
		).toBe(false);
		await act(async () => setGameFn(nextGame));
		expect(
			document.querySelector<HTMLButtonElement>('[data-ui="GameSaveMenu"] button')?.disabled,
		).toBe(true);
		await act(async () => setGameFn(game));
		expect(reads).toBe(2);
		expect(
			document.querySelector<HTMLButtonElement>('[data-ui="GameSaveMenu"] button')?.disabled,
		).toBe(true);
		await act(async () => {
			freshRead.resolve();
			await freshRead.promise;
		});
		expect(
			document.querySelector<HTMLButtonElement>('[data-ui="GameSaveMenu"] button')?.disabled,
		).toBe(true);
	});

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

	it("animates Escape close through the owned motion lifecycle", async () => {
		const { container } = await renderMenu();
		await openMenu(container);
		await pressEscape();
		expect(container.querySelector('[data-phase="exiting"]')).not.toBeNull();
		const exitCompletion = motionTestRuntime.completions.length - 1;
		await finishMotion(exitCompletion);
		expect(container.querySelector('[data-ui="GameMenu"]')).toBeNull();
	});

	it("reverses rapid Escape during enter without duplicate overlays", async () => {
		const { container } = await renderMenu();
		await pressEscape();
		expect(buttonByText(container, "Start over").disabled).toBe(true);
		expect(container.querySelectorAll('[data-ui="GameMenuBackdrop"]')).toHaveLength(1);
		const enteringCompletion = motionTestRuntime.completions.length - 1;
		await pressEscape();
		expect(container.querySelector('[data-phase="exiting"]')).not.toBeNull();
		await finishMotion(enteringCompletion);
		expect(container.querySelector('[data-phase="exiting"]')).not.toBeNull();
		const exitCompletion = motionTestRuntime.completions.length - 1;
		await finishMotion(exitCompletion);
		expect(container.querySelector('[data-ui="GameMenuBackdrop"]')).toBeNull();
	});

	it("navigates from the open menu through one native View Transition", async () => {
		const { container, router } = await renderMenu();
		await openMenu(container);
		viewTransitionStartPhases.splice(0);

		await act(async () => buttonByText(container, "Settings").click());
		await vi.waitFor(() => expect(router.state.location.pathname).toBe("/desktop/settings"));
		expect(router.state.location.search).toEqual({});
		expect(viewTransitionStartPhases).toEqual([
			"open",
		]);
	});

	it("shows the save-scoped Cheats destination only when application Cheat tools are available", async () => {
		const disabled = await renderMenu({
			game: createGame(),
		});
		await openMenu(disabled.container);
		expect(
			Array.from(disabled.container.querySelectorAll("button")).some(
				(button) => button.textContent === "Cheats",
			),
		).toBe(false);

		await act(async () => {
			for (const root of roots.splice(0)) root.unmount();
		});
		document.body.replaceChildren();
		motionTestRuntime.reset();
		motionTestRuntime.autoComplete = false;

		const enabled = await renderMenu({
			game: createGame(),
			cheatsAvailable: true,
		});
		await openMenu(enabled.container);
		await act(async () => buttonByText(enabled.container, "Cheats").click());
		await vi.waitFor(() =>
			expect(enabled.router.state.location.pathname).toBe(
				"/desktop/game/package%3Amenu/cheats",
			),
		);
	});

	it("loads only an available exact slot from the floating picker", async () => {
		const game = {
			...createGame(),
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
		await act(async () => buttonByText(container, "Load").click());
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="GameSaveMenu"]')).not.toBeNull(),
		);
		const buttons = () => [
			...document.querySelectorAll<HTMLButtonElement>('[data-ui="GameSaveMenu"] button'),
		];
		await vi.waitFor(() => expect(buttons()[0]?.disabled).toBe(false));
		expect(buttons()).toHaveLength(5);
		expect(
			buttons()
				.slice(1)
				.every((button) => button.disabled),
		).toBe(true);
		await act(async () => buttons()[0]!.click());
		await vi.waitFor(() =>
			expect(router.state.location.pathname).toBe("/desktop/game/package%3Amenu/action/load"),
		);
		expect(router.state.location.search).toEqual({
			slot: "manual",
		});
	});

	it("runs one explicit save while disabling overlapping menu actions", async () => {
		const gate = deferred();
		const flush = vi.fn(() => gate.promise);
		const game = createGame(fromPromiseFx(flush));
		const { container } = await renderMenu({
			game,
		});
		await openMenu(container);
		const save = buttonByText(container, "Save");
		const returnToGame = buttonByText(container, "Return to game");

		await act(async () => {
			save.click();
			save.click();
			returnToGame.click();
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		expect(flush).toHaveBeenCalledOnce();
		expect(container.querySelector('[data-phase="open"]')).not.toBeNull();
		await vi.waitFor(() =>
			expect(buttonByText(container, "Save and exit").disabled).toBe(true),
		);

		await act(async () => {
			gate.resolve();
			await gate.promise;
		});
		await vi.waitFor(() => expect(container.textContent).toContain("Saved."));
	});

	it("interrupts an owned save and releases its admission when the dialog is disposed", async () => {
		const interrupted = vi.fn();
		const game = createGame(
			Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(interrupted))),
		);
		const { container, setMenuMounted } = await renderMenu({
			game,
		});
		await openMenu(container);

		await act(async () => buttonByText(container, "Save").click());
		await vi.waitFor(() => expect(buttonByText(container, "Save").disabled).toBe(true));

		await act(async () => setMenuMounted(false));
		expect(container.querySelector('[data-ui="GameMenu"]')).toBeNull();
		await vi.waitFor(() => expect(interrupted).toHaveBeenCalledOnce());
		await act(async () => setMenuMounted(true));
		expect(container.querySelector('[data-phase="open"]')).not.toBeNull();
		await vi.waitFor(() => expect(buttonByText(container, "Save").disabled).toBe(false));
		expect(buttonByText(container, "Return to game").disabled).toBe(false);
	});

	it("keeps the menu open when the native close request fails", async () => {
		const { container, router } = await renderMenu({
			requestClose: () => Promise.reject(new Error("disk full")),
		});
		await openMenu(container);

		await act(async () => buttonByText(container, "Save and exit").click());
		await vi.waitFor(() =>
			expect(container.textContent).toContain(
				"Save and exit failed: Renderer lifecycle failed during request-close: disk full",
			),
		);
		expect(router.state.location.pathname).toBe("/desktop/game/package:menu/board");
	});

	it("uses the explicit reset action leaf after destructive confirmation", async () => {
		const { container, router } = await renderMenu();
		await openMenu(container);

		await act(async () => buttonByText(container, "Start over").click());
		await act(async () => buttonByText(container, "Start over").click());
		await vi.waitFor(() =>
			expect(router.state.location.pathname).toBe(
				"/desktop/game/package%3Amenu/action/reset",
			),
		);
	});

	it("keeps keyboard listeners balanced while the menu rerenders", async () => {
		const addEventListener = vi.spyOn(window, "addEventListener");
		const removeEventListener = vi.spyOn(window, "removeEventListener");
		const { container } = await renderMenu();
		const activeCountFn = () =>
			addEventListener.mock.calls.filter(([event]) => event === "keydown").length -
			removeEventListener.mock.calls.filter(([event]) => event === "keydown").length;
		const initialCount = activeCountFn();
		await openMenu(container);
		expect(activeCountFn()).toBe(initialCount);
		await pressEscape();
		await finishMotion(motionTestRuntime.completions.length - 1);
		expect(activeCountFn()).toBe(initialCount);
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());
