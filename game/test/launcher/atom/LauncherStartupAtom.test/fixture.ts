import { scheduleTask } from "@effect/atom-react";
import { Effect, Layer, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, vi } from "vitest";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { createTestAppearanceAccentPreferencesFx } from "~test/support/fx/createTestAppearanceAccentPreferencesFx";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { createTestCheatAvailabilityPreferencesFx } from "~test/support/fx/createTestCheatAvailabilityPreferencesFx";
import { createTestSoundPreferencesFx } from "~test/support/fx/createTestSoundPreferencesFx";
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
	installFx: () => Effect.die("unused"),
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
	Layer.effect(
		SoundPreferences,
		createTestSoundPreferencesFx(() => readTestRendererApiFn().sound),
	),
	Layer.effect(
		CheatAvailabilityPreferences,
		createTestCheatAvailabilityPreferencesFx(() => readTestRendererApiFn().cheats),
	),
	Layer.effect(
		AppearanceAccentPreferences,
		createTestAppearanceAccentPreferencesFx(() => readTestRendererApiFn().appearance),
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
	});
	const writeSoundFn = vi.fn();
	const writeLogFn = vi.fn(() => Promise.resolve());
	const readSoundFn = vi.fn(() => Promise.resolve(defaultSoundSettings));
	vi.stubGlobal("serakki", {
		appearance: {
			readAccentFn: async () => "rose",
		},
		cheats: {
			readAvailableFn: async () => false,
		},
		...(nativeWindow
			? {
					window: {
						readModeFn: async () => "bordered",
					},
				}
			: {}),
		sound: {
			readFn: readSoundFn,
			writeFn: writeSoundFn,
		},
		diagnostics: {
			writeApplicationFn: writeLogFn,
		},
	});
	return {
		registry,
		writeSoundFn,
		writeLogFn,
		readSoundFn,
	};
};
