import { scheduleTask } from "@effect/atom-react";
import { Effect, Layer, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, vi } from "vitest";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { RendererLifecycleOwnerAtom } from "~/renderer/atom/RendererLifecycleOwnerAtom";
import { RendererLifecycle } from "~/renderer/service/RendererLifecycle";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { Preferences } from "~/settings/service/Preferences";
import type { PreferencesPatch } from "~/settings/type/PreferencesPatch";
import type { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { prepareLauncherHeroFx } from "~/launcher/fx/prepareLauncherHeroFx";
import { prepareGameLauncherStartupFx } from "~/launcher/fx/prepareGameLauncherStartupFx";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { createTestPreferencesFx } from "~test/support/fx/createTestPreferencesFx";
import { TestPlayerPreferences } from "~test/support/TestPlayerPreferences";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";

const registries: AtomRegistry.AtomRegistry[] = [];
const catalog: GameDirectoryCatalog = {
	awaitIdleFx: Effect.void,
	state: Effect.runSync(
		SubscriptionRef.make<GameDirectoryCatalog.State>({
			type: "ready",
			games: [],
		}),
	),
	refreshFx: Effect.void,
	importFileFx: () => Effect.die("unused"),

	removeFx: () => Effect.die("unused"),
};
const lifecycle: RendererLifecycle = {
	subscribeSimulationPauseFx: () => Effect.void,
	subscribeSystemPauseFx: () => Effect.void,
	requestCloseFx: Effect.void,
	waitUntilVisibleFx: Effect.succeed(0),
};

export const LauncherStartupHostLayer = Layer.mergeAll(
	Layer.succeed(GameDirectoryCatalog, catalog),
	Layer.succeed(RendererLifecycle, lifecycle),
	Layer.effect(
		ApplicationDiagnostics,
		createTestApplicationDiagnosticsFx(() => readTestRendererApiFn()?.diagnostics),
	),
	Layer.effect(Preferences, PlayerPreferences).pipe(
		Layer.provideMerge(Layer.effect(PlayerPreferences, createTestPreferencesFx())),
	),
);

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

export const prepareDefaultStartupFn = (nativeWindow = true) => {
	const registry = AtomRegistry.make({
		defaultIdleTTL: 400,
		scheduleTask,
	});
	registries.push(registry);
	registry.set(GameDirectoryCatalogOwnerAtom, catalog);
	registry.set(RendererLifecycleOwnerAtom, lifecycle);
	registry.set(LauncherStartupConfigAtom, {
		heroUrl: "hero.png",
		heroFx: prepareLauncherHeroFx({
			fallbackUrl: "hero.png",
		}),
		startupFx: prepareGameLauncherStartupFx(),
	});
	const updatePreferencesFn =
		vi.fn<(patch: PreferencesPatch<PlayerPreferencesSchema.Type>) => Promise<void>>();
	const writeLogFn = vi.fn(() => Promise.resolve());
	const readPreferencesFn = vi.fn<() => Promise<PlayerPreferencesSchema.Type>>(() =>
		Promise.resolve(TestPlayerPreferences),
	);
	vi.stubGlobal("serakki", {
		preferences: {
			readFn: readPreferencesFn,
			updateFn: updatePreferencesFn,
		},
		...(nativeWindow
			? {
					window: {
						readModeFn: async () => "bordered",
					},
				}
			: {}),
		diagnostics: {
			writeApplicationFn: writeLogFn,
		},
	});
	return {
		registry,
		updatePreferencesFn,
		writeLogFn,
		readPreferencesFn,
	};
};
