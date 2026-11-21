// long-file: 301 lines; one Settings route harness shared by the five Settings tests: router, registry, renderer runtime, mocked preference writes and their cleanup.
// @vitest-environment jsdom
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { RegistryContext } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	redirect,
	RouterProvider,
} from "@tanstack/react-router";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import type { PreferencesPatch } from "~/settings/type/PreferencesPatch";
import type { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";
import { TestPlayerPreferences } from "~test/support/TestPlayerPreferences";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { Route as SettingsRouteDefinition } from "~/@routes/_app/_launcher/settings";
import { Route as DevSettingsRouteDefinition } from "~/@routes/_app/_launcher/settings/dev";
import { Route as GameSettingsRouteDefinition } from "~/@routes/_app/_launcher/settings/game";
import { Route as SoundSettingsRouteDefinition } from "~/@routes/_app/_launcher/settings/sound";
import { createInstalledGameFixture } from "~test/installed-game/support/createInstalledGameFixture";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import {
	adoptTestGameEngineResourceFx,
	createTestRendererRuntime,
} from "~test/support/createTestRendererRuntime";

const SettingsRoute = SettingsRouteDefinition.options.component;
const DevSection = DevSettingsRouteDefinition.options.component;
const GameSection = GameSettingsRouteDefinition.options.component;
const SoundSection = SoundSettingsRouteDefinition.options.component;
if (SettingsRoute === undefined) throw new Error("Settings route component is missing.");
if (DevSection === undefined) throw new Error("Dev Settings route component is missing.");
if (GameSection === undefined) throw new Error("Game Settings route component is missing.");
if (SoundSection === undefined) throw new Error("Sound Settings route component is missing.");

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

export const roots: Array<ReturnType<typeof createRoot>> = [];
export const registries: Array<ReturnType<typeof AtomRegistry.make>> = [];
const runtimeHarnesses: Array<ReturnType<typeof createTestRendererRuntime>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const runtimeHarness of runtimeHarnesses.splice(0)) {
		await runtimeHarness.rendererRuntime.dispose();
		runtimeHarness.atomRegistry.dispose();
	}
	for (const registry of registries.splice(0)) registry.dispose();
	vi.restoreAllMocks();
	document.body.replaceChildren();
	Reflect.deleteProperty(window, "serakki");
});

const createDeferred = () => {
	let resolve: () => void = () => undefined;
	let reject: (error: unknown) => void = () => undefined;
	const promise = new Promise<void>((complete, fail) => {
		resolve = complete;
		reject = fail;
	});
	return {
		promise,
		reject,
		resolve,
	};
};
export const buttonByText = (container: ParentNode, text: string) => {
	const button = Array.from(container.querySelectorAll("button")).find(
		(candidate) => candidate.textContent === text,
	);
	if (!(button instanceof HTMLButtonElement)) throw new Error(`Expected ${text}.`);
	return button;
};

export const linkByText = (container: ParentNode, text: string) => {
	const link = Array.from(container.querySelectorAll("a")).find(
		(candidate) => candidate.textContent === text,
	);
	if (!(link instanceof HTMLAnchorElement)) throw new Error(`Expected ${text}.`);
	return link;
};

export const settingsOptionByValue = async (
	container: ParentNode,
	ownerDataUi: string,
	value: string,
) => {
	const owner = Array.from(container.querySelectorAll<HTMLElement>("[data-ui]")).find(
		(candidate) => candidate.dataset.ui === ownerDataUi,
	);
	const trigger = owner?.querySelector<HTMLButtonElement>('[data-ui="SelectTrigger"]');
	if (trigger === undefined || trigger === null)
		throw new Error(`Expected ${ownerDataUi} selector.`);
	await act(async () => trigger.click());
	const option = document.querySelector<HTMLButtonElement>(
		`[data-action="select window mode ${value}"]`,
	);
	if (option === null) throw new Error(`Expected ${ownerDataUi} option ${value}.`);
	return option;
};

export const renderSettings = async (
	initialEntries: ReadonlyArray<string>,
	{
		developerMode = true,
		activeGame = false,
		deferWindowMode = false,
		beforeGameLoadFn,
	}: {
		readonly developerMode?: boolean;
		readonly activeGame?: boolean;
		readonly deferWindowMode?: boolean;
		readonly beforeGameLoadFn?: () => Promise<void>;
	} = {},
) => {
	const deferred = createDeferred();
	const updatePreferences = vi.fn<
		(patch: PreferencesPatch<PlayerPreferencesSchema.Type>) => Promise<void>
	>(() => Promise.resolve());
	const openDiagnostics = vi.fn(() => Promise.resolve());
	const hardReset = vi.fn(() => Promise.resolve());
	const openUserData = vi.fn(() => Promise.resolve());
	const registry = AtomRegistry.make({
		initialValues: [
			[
				WindowModeAtom,
				"default",
			],
		],
	});
	const writeWindowMode = vi.fn((mode: "default" | "bordered" | "fullscreen") => {
		return (deferWindowMode ? deferred.promise : Promise.resolve()).then(() => {
			registry.set(WindowModeAtom, mode);
		});
	});
	registries.push(registry);
	Object.defineProperty(window, "scrollTo", {
		configurable: true,
		value: vi.fn(),
	});
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			preferences: {
				readFn: async () => TestPlayerPreferences,
				updateFn: updatePreferences,
			},
			diagnostics: {
				openDirectoryFn: openDiagnostics,
			},
			userData: {
				openDirectoryFn: openUserData,
				hardResetFn: hardReset,
			},
			window: {
				writeModeFn: writeWindowMode,
			},
		},
	});
	let game: GameEngine | null = null;
	if (activeGame) {
		const config = createJobTestConfig();
		const { game: createdGame } = createInstalledGameFixture({
			directory: {
				packageId: "package:settings",
				contentHash: "content:settings",
				title: "Settings game",
				version: "1.0",
				serakki: "1.0",
				source: "user",
			},
			config: prepareGameConfigFn(config),
			resources: [],
			getResourceUrlFn: () => "blob:test",
			saveKey: {
				packageId: "package:settings",
			},
		});
		const runtimeHarness = createTestRendererRuntime({
			createResourceFx: () => createGameEngineResourceFx(createdGame),
		});
		runtimeHarnesses.push(runtimeHarness);
		game = (
			await runtimeHarness.rendererRuntime.runPromise(
				adoptTestGameEngineResourceFx(createdGame.directory.packageId),
			)
		).game;
	}
	const rootRoute = createRootRoute({
		beforeLoad: () => ({
			developerMode,
		}),
		component: Outlet,
	});
	const settingsRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/settings",
		component: () =>
			createElement(
				RegistryContext.Provider,
				{
					value: registry,
				},
				createElement(SettingsRoute),
			),
	});
	const settingsIndexRoute = createRoute({
		getParentRoute: () => settingsRoute,
		path: "/",
		beforeLoad: () => {
			throw redirect({
				to: "/settings/game",
				replace: true,
			});
		},
	});
	const settingsGameRoute = createRoute({
		getParentRoute: () => settingsRoute,
		path: "/game",
		component: GameSection,
	});
	const settingsSoundRoute = createRoute({
		getParentRoute: () => settingsRoute,
		path: "/sound",
		component: SoundSection,
	});
	const settingsDevRoute = createRoute({
		getParentRoute: () => settingsRoute,
		path: "/dev",
		beforeLoad: (options) => {
			const beforeLoadFn = DevSettingsRouteDefinition.options.beforeLoad;
			if (beforeLoadFn === undefined) throw new Error("Missing Dev route admission.");
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: This isolated router has different parent route IDs and no document host; the real Dev gate consumes only its supplied developerMode context.
			return beforeLoadFn(options as unknown as Parameters<typeof beforeLoadFn>[0]);
		},
		component: DevSection,
	});
	const mainMenuRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/main-menu",
		component: () => createElement("p", null, "Main menu destination"),
	});
	const gameRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/game/$packageId",
		beforeLoad: beforeGameLoadFn,
		component: () => createElement("p", null, "Game destination"),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			settingsRoute.addChildren([
				settingsIndexRoute,
				settingsGameRoute,
				settingsSoundRoute,
				settingsDevRoute,
			]),
			mainMenuRoute,
			gameRoute,
		]),
		history: createMemoryHistory({
			initialEntries: [
				...initialEntries,
			],
		}),
	});
	await router.load();
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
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
		deferred,
		game,
		root,
		router,
		updatePreferences,
		writeWindowMode,
		openDiagnostics,
		openUserData,
		hardReset,
		registry,
	};
};
