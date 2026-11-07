import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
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
import { Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import { SettingsCommandAtom } from "~/application-settings/atom/SettingsCommandAtom";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import { GameMenuSettings } from "~/game-menu/ui/GameMenuSettings";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { createInstalledGameFixture } from "~test/installed-game/support/createInstalledGameFixture";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";

vi.mock("motion/react", async () => import("~test/ui/support/motionReactMock"));
import type { useSettingsModel } from "~/application-settings/ui/useSettingsModel";

const gameIdentity = {
	...createInstalledGameFixture().game,
	requestFn: vi.fn(() => Promise.reject(new Error("Navigation must not change Simple mode."))),
};
let model: useSettingsModel.Output | undefined;
vi.mock("~/application-settings/ui/ModelProvider", async (importOriginalFn) => {
	const original =
		await importOriginalFn<typeof import("~/application-settings/ui/ModelProvider")>();
	return {
		ModelProvider: (props: ComponentProps<typeof original.ModelProvider>) => {
			model = props.model;
			return <original.ModelProvider {...props} />;
		},
	};
});
const readModelFn = () => {
	if (!model) throw new Error("Expected mounted Cloud Settings.");
	return model;
};
const soundWriteFn = vi.fn<SoundPreferences["writeVolumeFx"]>(() => Effect.void);
const languageWriteFn = vi.fn<GameLanguagePreferences["writeFx"]>(() => Effect.void);
const cheatWriteFn = vi.fn<CheatAvailabilityPreferences["writeFx"]>(() => Effect.void);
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

const renderSettingsFn = async (actualReceipt = false) => {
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
		path: "/my/game/$packageId",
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
				mainMenuFn: async () => {},
				loadFn: async () => {},
				hardResetFn: async () => {},
			},
		});
		menuControl = menu;
		settingsActions = actions;
		return actions.panel === "settings" ? (
			<GameMenuSettings
				game={gameIdentity}
				onCloseFn={() => closeFn() && actions.closePanelFn()}
			/>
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
					<GameMenuSettings
						game={gameIdentity}
						onCloseFn={closeFn}
					/>
				)}
			</div>
		),
	});
	const awayRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/my/mini/home",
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
				"/my/game/exact.package/board",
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
		await act(async () => menu.openFn());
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
					to: "/my/mini/home",
				});
			});
			await vi.waitFor(() => expect(waitingFn).toHaveBeenCalledOnce());
			return {
				settled: departure,
			};
		},
	};
};

it.each([
	"Back",
	"Escape",
])("does not let %s replace another accepted navigation", async (action) => {
	const f = await renderSettingsFn();
	const retained = readModelFn();
	const departure = await f.departFn();
	try {
		expect(f.router.state.status).toBe("pending");
		const calls = f.commitFn.mock.calls.length;
		const escape = new KeyboardEvent("keydown", {
			key: "Escape",
			cancelable: true,
		});
		await act(async () => {
			if (action === "Back") retained.goBackFn();
			else window.dispatchEvent(escape);
		});
		expect(f.commitFn).toHaveBeenCalledTimes(calls);
		expect(f.closeFn).not.toHaveBeenCalled();
		expect(escape.defaultPrevented).toBe(false);
		expect(f.registry.get(SettingsCommandAtom)).toEqual({
			kind: "idle",
		});
	} finally {
		f.gate.resolve();
		await act(async () => {
			await departure.settled;
		});
	}
	expect(f.router.state.resolvedLocation?.pathname).toBe("/my/mini/home");
});

it("writes browser preferences without native services and rejects retained input during another navigation", async () => {
	const f = await renderSettingsFn();
	const retained = readModelFn();
	expect(Reflect.get(window, "serakki")).toBeUndefined();
	expect(retained.selectWindowModeFn).toBeUndefined();
	expect(f.container.querySelector('[data-action="open dev settings"]')).toBeNull();
	const location = f.router.state.location.href;
	const board = f.container.querySelector('[data-ui="Board"]');
	await act(async () => {
		retained.setSoundVolumeFn("master", 35);
		retained.setGameLanguageFn("cs");
	});
	await vi.waitFor(() => {
		expect(soundWriteFn).toHaveBeenCalledWith("master", 35);
		expect(languageWriteFn).toHaveBeenCalledWith("cs");
	});
	expect(f.registry.get(GameLanguageAtom)).toBe("cs");
	expect(f.router.state.location.href).toBe(location);
	expect(f.container.querySelector('[data-ui="Board"]')).toBe(board);
	await act(async () => readModelFn().goBackFn());
	await vi.waitFor(() => expect(f.closeFn).toHaveBeenCalledOnce());
	expect(f.router.state.location.href).toBe(location);
	soundWriteFn.mockClear();
	languageWriteFn.mockClear();
	const before = f.registry.get(SoundSettingsAtom);
	const languageBefore = f.registry.get(GameLanguageAtom);
	const departure = await f.departFn();
	try {
		const cheat = f.container.querySelector<HTMLInputElement>(
			'[data-ui="SettingsCheatAvailability"] input',
		);
		const simpleMode = f.container.querySelector<HTMLInputElement>(
			'[data-ui="SettingsSimpleMode"] input',
		);
		const language = f.container.querySelector<HTMLButtonElement>(
			'[data-action="choose language"]',
		);
		const back = f.container.querySelector<HTMLButtonElement>('[data-action="go back"]');
		if (!cheat || !simpleMode || !language || !back)
			throw new Error("Expected retained Settings controls.");
		expect(cheat.disabled).toBe(true);
		expect(simpleMode.disabled).toBe(true);
		expect(language.disabled).toBe(true);
		expect(back.disabled).toBe(true);
		await act(async () => {
			cheat.click();
			simpleMode.click();
			retained.setCheatToolsAvailableFn(true);
			retained.setSoundVolumeFn("master", 35);
			retained.setGameLanguageFn("cs");
		});
		expect(cheatWriteFn).not.toHaveBeenCalled();
		expect(gameIdentity.requestFn).not.toHaveBeenCalled();
		expect(soundWriteFn).not.toHaveBeenCalled();
		expect(languageWriteFn).not.toHaveBeenCalled();
		expect(f.registry.get(GameLanguageAtom)).toBe(languageBefore);
		expect(f.registry.get(SoundSettingsAtom)).toBe(before);
	} finally {
		f.gate.resolve();
		await act(async () => {
			await departure.settled;
		});
	}
});

it("keeps a refused close usable and retires an acknowledged close before retained input", async () => {
	const f = await renderSettingsFn(true);
	expect(f.container.querySelector('[data-ui="GameMenuSettings"]')).not.toBeNull();
	const retained = readModelFn();
	f.closeFn.mockReturnValueOnce(false);
	await act(async () => retained.goBackFn());
	expect(f.registry.get(SettingsCommandAtom)).toEqual({
		kind: "idle",
	});
	expect(f.closeFn).toHaveBeenCalledOnce();
	expect(f.container.querySelector('[data-ui="GameMenuSettings"]')).not.toBeNull();
	await act(async () => readModelFn().setSoundVolumeFn("master", 20));
	await vi.waitFor(() => expect(soundWriteFn).toHaveBeenCalledExactlyOnceWith("master", 20));
	expect(f.container.querySelector('[data-ui="GameMenuSettings"]')).not.toBeNull();
	const accepted = readModelFn();
	await act(async () => {
		accepted.goBackFn();
		accepted.setSoundVolumeFn("master", 35);
	});
	expect(f.closeFn).toHaveBeenCalledTimes(2);
	expect(f.container.querySelector('[data-ui="GameMenuSettings"]')).toBeNull();
	expect(soundWriteFn).toHaveBeenCalledExactlyOnceWith("master", 20);
});
