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
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import { GameMenuSettings } from "~/game-menu/ui/GameMenuSettings";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { createInstalledGameFixture } from "~test/installed-game/support/createInstalledGameFixture";

export const gameIdentity = {
	...createInstalledGameFixture().game,
	requestFn: vi.fn(() => Promise.reject(new Error("Navigation must not change Simple mode."))),
};
export const soundWriteFn = vi.fn<SoundPreferences["writeVolumeFx"]>(() => Effect.void);
export const languageWriteFn = vi.fn<GameLanguagePreferences["writeFx"]>(() => Effect.void);
export const cheatWriteFn = vi.fn<CheatAvailabilityPreferences["writeFx"]>(() => Effect.void);
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() =>
	Effect.runPromise(
		RendererRuntime.installFx(
			Layer.mergeAll(
				Layer.succeed(SimpleModePreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
				}),
				Layer.succeed(GameOnboardingPreferences, {
					readWriteRevisionFn: () => 0,
					acknowledgeIfUnchangedFx: () => Effect.void,
					readFx: Effect.succeed(true),
					writeFx: () => Effect.void,
				}),
				Layer.succeed(CursorSizePreferences, {
					readFx: Effect.succeed(48),
					writeFx: () => Effect.void,
				}),
				Layer.succeed(GameLanguagePreferences, {
					readFx: Effect.succeed("en" as const),
					writeFx: (language) => Effect.suspend(() => languageWriteFn(language)),
				}),
				Layer.succeed(SoundPreferences, {
					readFx: Effect.succeed(defaultSoundSettings),
					writeVolumeFx: (channel, volume) =>
						Effect.suspend(() => soundWriteFn(channel, volume)),
				}),
				Layer.succeed(CheatAvailabilityPreferences, {
					readFx: Effect.succeed(false),
					writeFx: (available) => Effect.suspend(() => cheatWriteFn(available)),
				}),
			),
		),
	),
);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	soundWriteFn.mockReset().mockReturnValue(Effect.void);
	cheatWriteFn.mockReset().mockReturnValue(Effect.void);
	languageWriteFn.mockReset().mockReturnValue(Effect.void);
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
