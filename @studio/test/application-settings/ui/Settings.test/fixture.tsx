// @vitest-environment jsdom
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
import type { CompletionStatus } from "~studio-electron/contract/cli/CompletionStatus";
import type { InstallationStatus } from "~studio-electron/contract/cli/InstallationStatus";
import { Route as SettingsRouteDefinition } from "~studio/@routes/desktop/_launcher/settings";
import { Route as DevSettingsRouteDefinition } from "~studio/@routes/desktop/_launcher/settings/dev";
import { Route as GeneralSettingsRouteDefinition } from "~studio/@routes/desktop/_launcher/settings/general";
import { Route as SoundSettingsRouteDefinition } from "~studio/@routes/desktop/_launcher/settings/sound";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";
const SettingsRoute = SettingsRouteDefinition.options.component;
const DevSection = DevSettingsRouteDefinition.options.component;
const GeneralSection = GeneralSettingsRouteDefinition.options.component;
const SoundSection = SoundSettingsRouteDefinition.options.component;
if (SettingsRoute === undefined) throw new Error("Settings route component is missing.");
if (DevSection === undefined) throw new Error("Dev Settings route component is missing.");
if (GeneralSection === undefined) throw new Error("Game Settings route component is missing.");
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
	Reflect.deleteProperty(window, "serakkiStudio");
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
	const trigger = owner?.querySelector<HTMLButtonElement>('[data-ui="StudioSelectTrigger"]');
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
		deferWindowMode = false,
		beforeProjectLoadFn,
		cliStatus = {
			type: "unavailable",
			message: "Available in packaged builds.",
		},
		completionStatus = {
			type: "unavailable",
			message: "Available in packaged builds.",
		},
	}: {
		readonly developerMode?: boolean;
		readonly deferWindowMode?: boolean;
		readonly beforeProjectLoadFn?: () => Promise<void>;
		readonly cliStatus?: InstallationStatus;
		readonly completionStatus?: CompletionStatus;
	} = {},
) => {
	const deferred = createDeferred();
	const writeSound = vi.fn(() => Promise.resolve());
	const openDiagnostics = vi.fn(() => Promise.resolve());
	const openUserData = vi.fn(() => Promise.resolve());
	const replaceCli = vi.fn(() =>
		Promise.resolve({
			type: "installed" as const,
			commandPath: "/tmp/serakki-cli",
		}),
	);
	const readCliStatus = vi.fn(() => Promise.resolve(cliStatus));
	const readCompletionStatus = vi.fn(() => Promise.resolve(completionStatus));
	const uninstallCompletion = vi.fn(() =>
		Promise.resolve({
			type: "not-installed",
			completionPath: "/tmp/_serakki-cli",
			shell: "zsh",
		} satisfies CompletionStatus),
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
	Object.defineProperty(window, "serakkiStudio", {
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
			sound: {
				writeFn: writeSound,
			},
			diagnostics: {
				openDirectoryFn: openDiagnostics,
			},
			userData: {
				openDirectoryFn: openUserData,
			},
			window: {
				writeModeFn: writeWindowMode,
			},
		},
	});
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
				createElement(SettingsRoute),
			),
	});
	const settingsIndexRoute = createRoute({
		getParentRoute: () => settingsRoute,
		path: "/",
		beforeLoad: () => {
			throw redirect({
				to: "/desktop/settings/general",
				replace: true,
			});
		},
	});
	const settingsGeneralRoute = createRoute({
		getParentRoute: () => settingsRoute,
		path: "/general",
		component: GeneralSection,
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
		path: "/desktop/studio/$projectId",
		beforeLoad: beforeProjectLoadFn,
		component: () => createElement("p", null, "Game destination"),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			settingsRoute.addChildren([
				settingsIndexRoute,
				settingsGeneralRoute,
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
		root,
		router,
		writeSound,
		writeWindowMode,
		openDiagnostics,
		openUserData,
		readCliStatus,
		readCompletionStatus,
		replaceCli,
		uninstallCompletion,
		registry,
	};
};
