import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
// @vitest-environment jsdom

import { Effect } from "effect";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { afterEach, describe, expect, it, vi } from "vitest";
import { CatalogAtom } from "~/game-catalog/atom/CatalogAtom";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { AboutPortraitImagesAtom } from "~/launcher/atom/AboutPortraitImagesAtom";
import { routeTree } from "~/_route";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";

const packageLoad = vi.hoisted(() => vi.fn());
vi.mock("~/game-catalog/fx/loadGameDirectoryFx", () => ({
	loadGameDirectoryFx: ({ packageId }: { readonly packageId: string }) =>
		Effect.sync(() => {
			packageLoad(packageId);
			return {
				payload: {
					config: {
						resources: {
							"avatar-01": "portrait",
						},
					},
					resources: [
						{
							uid: "portrait",
							type: "image",
							url: "/portrait.png",
						},
					],
				},
			};
		}),
}));

// Feature lifecycle is registry-local here; process supervision has its owning regression suite.
vi.mock("~/application-runtime/service/RendererRuntime", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/application-runtime/service/RendererRuntime")>();
	return {
		...original,
		RendererRuntime: {
			contextEffect: Effect.suspend(() => {
				const runtime = runtimes.at(-1);
				return runtime === undefined
					? Effect.die("The catalog test host has not been selected.")
					: runtime.rendererRuntime.contextEffect;
			}),
			runAtomCommandFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
		},
	};
});

vi.mock("~/application-settings/fx/readAppearanceAccentFx", () => ({
	readAppearanceAccentFx: () => Effect.succeed("rose"),
}));
vi.mock("~/application-settings/fx/readCheatAvailabilityFx", () => ({
	readCheatAvailabilityFx: () => Effect.succeed(false),
}));
vi.mock("~/application-settings/fx/readSoundSettingsFx", () => ({
	readSoundSettingsFx: () =>
		Effect.succeed({
			master: 100,
			music: 100,
			sfx: 100,
		}),
}));
vi.mock("~/launcher/atom/LauncherHeroAtom", () => ({
	LauncherHeroAtom: Atom.make(
		Effect.succeed({
			url: "/hero.png",
		}),
	),
}));

const runtimes: Array<ReturnType<typeof createTestRendererRuntime>> = [];
const serakkiDescriptor = Object.getOwnPropertyDescriptor(window, "serakki");
afterEach(async () => {
	for (const { rendererRuntime, atomRegistry } of runtimes.splice(0)) {
		await rendererRuntime.dispose();
		atomRegistry.dispose();
	}
	packageLoad.mockClear();
	if (serakkiDescriptor === undefined) Reflect.deleteProperty(window, "serakki");
	else Object.defineProperty(window, "serakki", serakkiDescriptor);
});

const defaultDescriptor = {
	packageId: "metadata-owned-game",
	filename: "default",
	contentHash: "a".repeat(64),
	title: "Selected mini game",
	runtime: "mini" as const,
	version: "1.0",
	serakki: "0.5.2",
	projectRevision: 1,
	source: "bundled" as const,
	isDefault: true,
	overridesBundled: false,
};
const companionDescriptor = {
	...defaultDescriptor,
	packageId: "companion-mini",
	filename: "serakki-mini.directory",
	isDefault: false,
};

describe("Launcher catalog integration", () => {
	it.each([
		{
			name: "an empty catalog remains repairable",
			candidates: [],
			expectedId: null,
		},
		{
			name: "default identity comes from bundled metadata",
			candidates: [
				defaultDescriptor,
			],
			expectedId: "metadata-owned-game",
		},
		{
			name: "a bundled companion remains selectable without replacing the default",
			candidates: [
				companionDescriptor,
				defaultDescriptor,
			],
			expectedId: "metadata-owned-game",
		},
		{
			name: "a user override of the exact default remains selected with a companion",
			candidates: [
				companionDescriptor,
				{
					...defaultDescriptor,
					source: "user" as const,
					filename: "custom download.directory",
					overridesBundled: true,
				},
			],
			expectedId: "metadata-owned-game",
		},
		{
			name: "a companion alone leaves the missing default repairable",
			candidates: [
				companionDescriptor,
			],
			expectedId: null,
		},
	])("$name", async ({ candidates, expectedId }) => {
		const list = vi.fn(() => candidates);
		const catalog = Effect.runSync(
			createGameDirectoryCatalogFx({
				listFx: Effect.sync(list),
			}).pipe(Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage)),
		);
		const selectedGameDirectoryCatalog0 = catalog;
		const selectedRendererLifecycle0 = Effect.runSync(
			createRendererLifecycleFx(() => ({
				onSystemPauseFn: () => () => undefined,
				onCloseFailedFn: () => () => undefined,
				forceCloseFn: () => undefined,
				requestCloseFn: () => Promise.resolve(),
				waitUntilVisibleFn: () => Promise.resolve(performance.now()),
			})),
		);
		const runtime = createTestRendererRuntime({
			createResourceFx: () => Effect.die("Unexpected Game acquisition."),
			directoryCatalog: selectedGameDirectoryCatalog0,
			rendererLifecycle: selectedRendererLifecycle0,
			windowModePreferences: {
				readFx: Effect.succeed("bordered"),
				writeFx: () =>
					Effect.die("The catalog fixture does not change native window mode."),
				subscribeFx: () => Effect.void,
			},
		});
		runtimes.push(runtime);
		const registry = runtime.atomRegistry;
		const saveList = vi.fn(async () => []);
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				directory: {
					listFn: list,
				},
				save: {
					listFn: saveList,
				},
			},
		});
		registry.set(GameDirectoryCatalogOwnerAtom, catalog);
		registry.set(RendererLifecycleOwnerAtom, selectedRendererLifecycle0);
		registry.set(LauncherStartupConfigAtom, {
			heroUrl: "/hero.png",
		});
		registry.mount(CatalogAtom);
		registry.mount(LauncherStartupAtom);

		await Effect.runPromise(
			AtomRegistry.getResult(registry, LauncherStartupAtom, {
				suspendOnWaiting: true,
			}),
		);

		const startup = registry.get(LauncherStartupAtom);
		if (!AsyncResult.isSuccess(startup)) throw new Error("Expected successful startup.");
		expect(startup.value.defaultPackageId).toBe(expectedId);
		expect(registry.get(GameDirectoryCatalogOwnerAtom)).toBe(catalog);
		expect(registry.get(CatalogAtom)).toEqual({
			type: "ready",
			games: candidates,
		});
		expect(list).toHaveBeenCalledOnce();

		const router = createRouter({
			routeTree,
			isServer: false,
			context: createTestRootContextFn({
				rendererRuntime: runtime.rendererRuntime,
			}),
			history: createMemoryHistory({
				initialEntries: [
					"/desktop/main-menu",
				],
			}),
		});
		await router.load();
		const menu = router.state.matches.find(
			(route) => route.routeId === "/desktop/_launcher/main-menu",
		);
		expect(menu?.status).toBe("success");
		expect(menu?.loaderData).toEqual({
			packageId: expectedId,
			saves: [],
		});
		await router.navigate({
			to: "/desktop/about",
		});
		expect(
			await Effect.runPromise(
				AtomRegistry.getResult(registry, AboutPortraitImagesAtom, {
					suspendOnWaiting: true,
				}),
			),
		).toEqual(
			expectedId === null
				? []
				: [
						"/portrait.png",
					],
		);
		await router.navigate({
			to: "/desktop/main-menu",
		});
		expect(list).toHaveBeenCalledOnce();
		expect(packageLoad.mock.calls).toEqual(
			expectedId === null
				? []
				: [
						[
							expectedId,
						],
					],
		);
		if (expectedId === null) expect(saveList).not.toHaveBeenCalled();
		else
			expect(saveList.mock.calls).toEqual([
				[
					{
						packageId: expectedId,
					},
				],
				[
					{
						packageId: expectedId,
					},
				],
			]);
	});
});
