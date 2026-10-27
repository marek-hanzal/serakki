import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { Effect } from "effect";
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
import type { CompletionStatus } from "~electron/contract/cli/CompletionStatus";
import type { InstallationStatus } from "~electron/contract/cli/InstallationStatus";
import type { Game } from "~/installed-game/type/Game";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { Route as SettingsRouteDefinition } from "~/@routes/desktop/_launcher/settings";
import { Route as CommonSettingsRouteDefinition } from "~/@routes/desktop/_launcher/settings/common";
import { Route as DevSettingsRouteDefinition } from "~/@routes/desktop/_launcher/settings/dev";
import { Route as GameSettingsRouteDefinition } from "~/@routes/desktop/_launcher/settings/game";
import { Route as SoundSettingsRouteDefinition } from "~/@routes/desktop/_launcher/settings/sound";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import {
	adoptTestGameEngineResourceFx,
	createTestRendererRuntime,
} from "~test/support/createTestRendererRuntime";
import { AccentDataset } from "~/application-settings/ui/AccentDataset";

const SettingsRoute = SettingsRouteDefinition.options.component;
const CommonSection = CommonSettingsRouteDefinition.options.component;
const DevSection = DevSettingsRouteDefinition.options.component;
const GameSection = GameSettingsRouteDefinition.options.component;
const SoundSection = SoundSettingsRouteDefinition.options.component;
if (SettingsRoute === undefined) throw new Error("Settings route component is missing.");
if (CommonSection === undefined) throw new Error("Common Settings route component is missing.");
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

export const settingsOptionByValue = (
	container: ParentNode,
	ownerDataUi: string,
	value: string,
) => {
	const owner = Array.from(container.querySelectorAll<HTMLElement>("[data-ui]")).find(
		(candidate) => candidate.dataset.ui === ownerDataUi,
	);
	const option = Array.from(
		owner?.querySelectorAll<HTMLButtonElement>('[data-ui="SettingsSegmentedChoiceOption"]') ??
			[],
	).find((candidate) => candidate.dataset.uiValue === value);
	if (option === undefined) throw new Error(`Expected ${ownerDataUi} option ${value}.`);
	return option;
};

export const renderSettings = async (
	initialEntries: ReadonlyArray<string>,
	{
		developerMode = true,
		activeGame = false,
		deferWindowMode = false,
		beforeGameLoadFn,
		cliStatus = {
			type: "unavailable",
			commandPath: "/tmp/serakki-cli",
			message: "Available in packaged builds.",
		},
		completionStatus = {
			type: "unavailable",
			message: "Available in packaged builds.",
		},
	}: {
		readonly developerMode?: boolean;
		readonly activeGame?: boolean;
		readonly deferWindowMode?: boolean;
		readonly beforeGameLoadFn?: () => Promise<void>;
		readonly cliStatus?: InstallationStatus;
		readonly completionStatus?: CompletionStatus;
	} = {},
) => {
	const deferred = createDeferred();
	const writeCheatAvailability = vi.fn(() => Promise.resolve());
	const writeSound = vi.fn(() => Promise.resolve());
	const openDiagnostics = vi.fn(() => Promise.resolve());
	const hardReset = vi.fn(() => Promise.resolve());
	const openUserData = vi.fn(() => Promise.resolve());
	const replaceCli = vi.fn(() =>
		Promise.resolve({
			type: "installed" as const,
			commandPath: cliStatus.commandPath,
		}),
	);
	const readCliStatus = vi.fn(() => Promise.resolve(cliStatus));
	const readCompletionStatus = vi.fn(() => Promise.resolve(completionStatus));
	const uninstallCompletion = vi.fn(() =>
		Promise.resolve({
			type: "not-installed" as const,
			completionPath:
				completionStatus.type === "unavailable"
					? "/tmp/_serakki-cli"
					: completionStatus.completionPath,
			shell:
				completionStatus.type === "unavailable" ? ("zsh" as const) : completionStatus.shell,
		}),
	);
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
			cli: {
				statusFn: readCliStatus,
				installFn: vi.fn(),
				replaceFn: replaceCli,
				uninstallFn: vi.fn(),
				completion: {
					statusFn: readCompletionStatus,
					installFn: vi.fn(),
					replaceFn: vi.fn(),
					uninstallFn: uninstallCompletion,
				},
			},
			cheats: {
				writeAvailableFn: writeCheatAvailability,
			},
			sound: {
				writeFn: writeSound,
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
		const session = await createTestGameSession({
			config: prepareGameConfigFn(config),
			tickIntervalMs: 60_000,
		});
		const createdGame: Game = {
			diagnosticSessionId: crypto.randomUUID(),
			...session,
			manualSaveFx: Effect.void,
			listSavesFx: Effect.succeed([]),
			prepareRestoreFx: () => Effect.succeed(Effect.void),
			directory: {
				packageId: "package:settings",
				contentHash: "content:settings",
				title: "Settings game",
				version: "1.0",
				serakki: "1.0",
				projectRevision: 1,
				source: "user",
			},
			config: prepareGameConfigFn(config),
			resources: [],
			getResourceUrlFn: () => "blob:test",
			saveKey: {
				packageId: "package:settings",
			},
		};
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
		path: "/desktop/settings",
		component: () =>
			createElement(
				RegistryContext.Provider,
				{
					value: registry,
				},
				createElement(AccentDataset),
				createElement(SettingsRoute),
			),
	});
	const settingsIndexRoute = createRoute({
		getParentRoute: () => settingsRoute,
		path: "/",
		beforeLoad: () => {
			throw redirect({
				to: "/desktop/settings/common",
				replace: true,
			});
		},
	});
	const settingsCommonRoute = createRoute({
		getParentRoute: () => settingsRoute,
		path: "/common",
		component: CommonSection,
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
		path: "/desktop/main-menu",
		component: () => createElement("p", null, "Main menu destination"),
	});
	const gameRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/game/$packageId",
		beforeLoad: beforeGameLoadFn,
		component: () => createElement("p", null, "Game destination"),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			settingsRoute.addChildren([
				settingsIndexRoute,
				settingsCommonRoute,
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
		writeCheatAvailability,
		writeSound,
		writeWindowMode,
		openDiagnostics,
		openUserData,
		hardReset,
		readCliStatus,
		readCompletionStatus,
		replaceCli,
		uninstallCompletion,
		registry,
	};
};
