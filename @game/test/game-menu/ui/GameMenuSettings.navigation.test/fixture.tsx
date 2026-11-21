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
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, vi } from "vitest";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { Preferences } from "~/settings/service/Preferences";
import { TestPlayerPreferences } from "~test/support/TestPlayerPreferences";
import { FixedPreferences } from "~test/support/FixedPreferences";
import { GameMenuSettings } from "~/game-menu/ui/GameMenuSettings";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { createInstalledGameFixture } from "~test/installed-game/support/createInstalledGameFixture";

export const gameIdentity = {
	...createInstalledGameFixture().game,
	requestFn: vi.fn(() => Promise.reject(new Error("Navigation must not change Simple mode."))),
};
export const updatePreferencesFn = vi.fn<PlayerPreferences["updateFx"]>(() => Effect.void);
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() =>
	Effect.runPromise(
		RendererRuntime.installFx(
			Layer.effect(Preferences, PlayerPreferences).pipe(
				Layer.provideMerge(
					Layer.succeed(PlayerPreferences, {
						...FixedPreferences,
						readFx: Effect.succeed({
							...TestPlayerPreferences,
							cursorSize: 48,
							tutorialSeen: true,
						}),
						updateFx: (patch) => Effect.suspend(() => updatePreferencesFn(patch)),
					}),
				),
			),
		),
	),
);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	updatePreferencesFn.mockReset().mockReturnValue(Effect.void);
});
afterAll(async () => {
	await RendererRuntime.dispose();
	RendererAtomRegistry.dispose();
});

export const renderSettingsFn = async (actualReceipt = false) => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const gate = Promise.withResolvers<void>();
	const waitingFn = vi.fn(() => gate.promise);
	const rootRoute = createRootRoute({
		component: Outlet,
	});
	const gameRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/game/$packageId",
		component: Outlet,
	});
	const closeFn = vi.fn(() => true);
	const engine = actualReceipt
		? Effect.runSync(createGameEngineResourceFx(gameIdentity)).game
		: undefined;
	let menuControl: GameMenuControl | undefined;
	let settingsActions: useGameMenuActions.Output | undefined;
	const SettingsReceiptHost = () => {
		const menu = useGameMenuControl();
		if (engine === undefined) throw new Error("Expected exact receipt Game.");
		const actions = useGameMenuActions({
			game: engine,
			phase: menu.phase,
			navigation: {
				captureLoadAdmissionFn: () => () => true,
				mainMenuFn: async () => {},
				loadFn: async () => {},
				hardResetFn: async () => {},
			},
		});
		menuControl = menu;
		settingsActions = actions;
		return actions.panel === "settings" ? (
			<GameMenuSettings onCloseFn={() => closeFn() && actions.closePanelFn()} />
		) : null;
	};
	const boardRoute = createRoute({
		getParentRoute: () => gameRoute,
		path: "/board",
		component: () => (
			<div data-ui="Board">
				{actualReceipt ? (
					<GameMenuProvider keyboardEnabled={false}>
						<SettingsReceiptHost />
					</GameMenuProvider>
				) : (
					<GameMenuSettings onCloseFn={closeFn} />
				)}
			</div>
		),
	});
	const awayRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/games",
		beforeLoad: waitingFn,
		component: () => <div data-ui="Hub" />,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			gameRoute.addChildren([
				boardRoute,
			]),
			awayRoute,
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/game/exact.package/board",
			],
		}),
		defaultPendingMs: 60000,
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	await act(async () => {
		await router.load();
		root.render(
			<RegistryContext value={registry}>
				<RouterProvider router={router} />
			</RegistryContext>,
		);
	});
	if (actualReceipt) {
		const menu = menuControl;
		if (menu === undefined) throw new Error("Expected mounted Game menu.");
		await act(async () => menu.openForSystemPauseFn());
		const enteringMenu = menuControl;
		if (enteringMenu === undefined) throw new Error("Expected entering Game menu.");
		await act(async () => enteringMenu.completeEnterFn());
		const actions = settingsActions;
		if (actions === undefined) throw new Error("Expected mounted Game menu actions.");
		await act(async () => actions.openSettingsFn());
	}
	const commitFn = vi.spyOn(router, "commitLocation");
	cleanups.push(async () => {
		gate.resolve();
		await act(async () => root.unmount());
		registry.dispose();
		container.remove();
	});
	return {
		registry,
		closeFn,
		router,
		container,
		gate,
		waitingFn,
		commitFn,
		departFn: async () => {
			let departure: Promise<void> | undefined;
			await act(async () => {
				departure = router.navigate({
					to: "/games",
				});
			});
			await vi.waitFor(() => expect(waitingFn).toHaveBeenCalledOnce());
			return {
				settled: departure,
			};
		},
	};
};
