// @vitest-environment jsdom
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";

import { scheduleTask } from "@effect/atom-react";
import { Cause, Effect, Exit, Layer, Scope, SubscriptionRef } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as Reactivity from "effect/reactivity/Reactivity";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { createTestAppearanceAccentPreferencesFx } from "~test/support/fx/createTestAppearanceAccentPreferencesFx";
import { createTestCheatAvailabilityPreferencesFx } from "~test/support/fx/createTestCheatAvailabilityPreferencesFx";
import { createTestSoundPreferencesFx } from "~test/support/fx/createTestSoundPreferencesFx";

import { afterEach, describe, expect, it, vi } from "vitest";
import { AccentAtom } from "~/application-settings/atom/AccentAtom";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { retryLauncherStartupAtom } from "~/launcher/atom/retryLauncherStartupAtom";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import { WindowModeReadyAtom } from "~/window-mode/atom/WindowModeReadyAtom";

import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import { createPreferencesFx } from "~/application-settings/fx/createPreferencesFx";
import * as soundReader from "~/application-settings/fx/readSoundSettingsFx";
import { PreferencesSchema } from "~/application-settings/schema/PreferencesSchema";

// Feature lifecycle is registry-local here; process supervision has its owning regression suite.
vi.mock("~/application-runtime/service/RendererRuntime", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~/application-runtime/service/RendererRuntime")>();
	return {
		...original,
		RendererRuntime: {
			contextEffect: original.RendererRuntime.contextEffect,
			runAtomCommandFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
		},
	};
});

vi.mock("~/launcher/fx/prepareLauncherHeroFx", () => ({
	prepareLauncherHeroFx: ({ fallbackUrl }: { fallbackUrl: string }) =>
		Effect.succeed({
			url: fallbackUrl,
		}),
}));

const registries: AtomRegistry.AtomRegistry[] = [];
const catalog: GameDirectoryCatalog = {
	awaitIdleFx: Effect.void,
	state: Effect.runSync(
		SubscriptionRef.make<GameDirectoryCatalog.State>({
			type: "loading",
		}),
	),
	refreshFx: Effect.void,
	importFileFx: () => Effect.die("unused"),
	installFx: () => Effect.die("unused"),
	removeFx: () => Effect.die("unused"),
};

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const prepareDefaultStartupFn = (includeWindowMode = true) => {
	const selectedGameDirectoryCatalog0 = {
		...catalog,
		state: Effect.runSync(
			SubscriptionRef.make<GameDirectoryCatalog.State>({
				type: "ready",
				games: [],
			}),
		),
	};
	const selectedRendererLifecycle0 = {
		subscribeSystemPauseFx: () => Effect.void,
		subscribeCloseFailuresFx: () => Effect.void,
		forceCloseFx: Effect.void,
		requestCloseFx: Effect.void,
		waitUntilVisibleFx: Effect.succeed(0),
	};
	const registry = AtomRegistry.make({
		initialValues: [
			[
				RendererCommandRuntime.layer,
				Layer.mergeAll(
					Layer.succeed(GameDirectoryCatalog, selectedGameDirectoryCatalog0),
					Layer.succeed(RendererLifecycle, selectedRendererLifecycle0),
					Layer.effect(
						ApplicationDiagnostics,
						createTestApplicationDiagnosticsFx(
							() => readTestRendererApiFn()?.diagnostics,
						),
					),
					Layer.effect(
						SoundPreferences,
						createTestSoundPreferencesFx(() => readTestRendererApiFn().sound),
					),
					Layer.effect(
						CheatAvailabilityPreferences,
						createTestCheatAvailabilityPreferencesFx(
							() => readTestRendererApiFn().cheats,
						),
					),
					Layer.effect(
						AppearanceAccentPreferences,
						createTestAppearanceAccentPreferencesFx(
							() => readTestRendererApiFn().appearance,
						),
					),
					includeWindowMode
						? Layer.effect(
								WindowModePreferences,
								createElectronWindowModePreferencesFx(
									() => readTestRendererApiFn().window,
								),
							)
						: Layer.empty,
				).pipe(Layer.provideMerge(Reactivity.layer)),
			],
		],

		defaultIdleTTL: 400,
		scheduleTask,
	});
	registries.push(registry);
	registry.set(GameDirectoryCatalogOwnerAtom, selectedGameDirectoryCatalog0);
	registry.set(RendererLifecycleOwnerAtom, selectedRendererLifecycle0);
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
		window: {
			readModeFn: async () => "bordered",
		},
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

describe("LauncherStartupAtom", () => {
	it("rejects a failed sound read and hydrates the accepted snapshot through the existing Retry", async () => {
		const scope = Effect.runSync(Scope.make());
		try {
			const stored = PreferencesSchema.parse({
				sound: {
					master: 80,
					music: 37,
					sfx: 40,
				},
				cheats: true,
				accent: "blue",
				lastPackageId: null,
			});
			const readSnapshotFn = vi.fn(() => new TextEncoder().encode(JSON.stringify(stored)));
			const writeSnapshotFn = vi.fn();
			const preferences = await Effect.runPromise(
				createPreferencesFx({
					readFx: Effect.sync(readSnapshotFn),
					writeFx: () => Effect.sync(writeSnapshotFn),
				}).pipe(Effect.provideService(Scope.Scope, scope)),
			);
			const { registry, writeSoundFn, writeLogFn, readSoundFn } = prepareDefaultStartupFn();
			const unavailable = new Error("Sound preference request failed");
			readSoundFn
				.mockRejectedValueOnce(unavailable)
				.mockImplementation(() => Effect.runPromise(preferences.soundPreferences.readFx));
			vi.spyOn(readTestRendererApiFn().cheats, "readAvailableFn").mockImplementation(() =>
				Effect.runPromise(preferences.cheatPreferences.readFx),
			);
			vi.spyOn(readTestRendererApiFn().appearance, "readAccentFn").mockImplementation(() =>
				Effect.runPromise(preferences.appearancePreferences.readAccentFx),
			);
			const previousSound = {
				master: 60,
				music: 20,
				sfx: 15,
			};
			registry.set(SoundSettingsAtom, previousSound);
			registry.mount(LauncherStartupAtom);
			await vi.waitFor(() => {
				const startup = registry.get(LauncherStartupAtom);
				expect(AsyncResult.isFailure(startup) && !startup.waiting).toBe(true);
				if (AsyncResult.isFailure(startup))
					expect(Cause.squash(startup.cause)).toBe(unavailable);
			});
			expect(registry.get(SoundSettingsAtom)).toEqual(previousSound);
			expect(await Effect.runPromise(preferences.soundPreferences.readFx)).toEqual(
				stored.sound,
			);

			registry.set(retryLauncherStartupAtom, undefined);
			await vi.waitFor(() => {
				const startup = registry.get(LauncherStartupAtom);
				expect(AsyncResult.isSuccess(startup) && !startup.waiting).toBe(true);
				if (AsyncResult.isSuccess(startup))
					expect(startup.value.sound).toEqual(stored.sound);
			});
			expect(registry.get(SoundSettingsAtom)).toEqual(stored.sound);
			expect(registry.get(CheatAvailabilityAtom)).toBe(stored.cheats);
			expect(readSoundFn).toHaveBeenCalledTimes(2);
			expect(readSnapshotFn).toHaveBeenCalledOnce();
			expect(writeSoundFn).not.toHaveBeenCalled();
			expect(writeSnapshotFn).not.toHaveBeenCalled();
			expect(writeLogFn).not.toHaveBeenCalled();
		} finally {
			await Effect.runPromise(Scope.close(scope, Exit.void));
		}
	});

	it("admits browser startup without reading or inventing a native window preference", async () => {
		const { registry } = prepareDefaultStartupFn(false);
		registry.mount(LauncherStartupAtom);
		await vi.waitFor(() => {
			const startup = registry.get(LauncherStartupAtom);
			expect(AsyncResult.isSuccess(startup) && !startup.waiting).toBe(true);
			if (AsyncResult.isSuccess(startup)) expect(startup.value.windowMode).toBeUndefined();
		});
		expect(registry.get(WindowModeReadyAtom)).toBe(false);
	});

	it("does not turn sound-reader defects into a successful startup", async () => {
		const { registry, writeLogFn } = prepareDefaultStartupFn();
		const defect = new Error("Unexpected sound-reader defect");
		vi.spyOn(soundReader, "readSoundSettingsFx").mockReturnValue(Effect.die(defect));
		registry.mount(LauncherStartupAtom);
		await vi.waitFor(() => {
			const startup = registry.get(LauncherStartupAtom);
			expect(AsyncResult.isFailure(startup) && !startup.waiting).toBe(true);
			if (AsyncResult.isFailure(startup)) expect(Cause.squash(startup.cause)).toBe(defect);
		});
		expect(writeLogFn).not.toHaveBeenCalled();
	});

	it("joins duplicate retry requests without restarting the active attempt", async () => {
		const { registry } = prepareDefaultStartupFn();
		let attempt = 0;
		let resolveRetry!: () => void;
		const retryGate = new Promise<void>((resolve) => {
			resolveRetry = resolve;
		});
		registry.set(LauncherStartupConfigAtom, {
			heroUrl: "hero.png",
			bootstrapFx: Effect.suspend(() => {
				attempt += 1;
				if (attempt === 1) return Effect.fail(new Error("first failed"));
				return Effect.promise(() => retryGate).pipe(
					Effect.as({
						accent: "rose" as const,
						defaultPackageId: "built-in",
						cheatsAvailable: false,
						sound: {
							master: 100,
							music: 100,
							sfx: 100,
						},
						windowMode: "bordered" as const,
					}),
				);
			}),
		});

		registry.mount(LauncherStartupAtom);
		await vi.waitFor(() =>
			expect(AsyncResult.isFailure(registry.get(LauncherStartupAtom))).toBe(true),
		);
		registry.set(retryLauncherStartupAtom, undefined);
		registry.set(retryLauncherStartupAtom, undefined);
		await vi.waitFor(() => {
			expect(registry.get(LauncherStartupAtom).waiting).toBe(true);
			expect(attempt).toBe(2);
		});

		resolveRetry();
		await vi.waitFor(() => {
			const startup = registry.get(LauncherStartupAtom);
			expect(AsyncResult.isSuccess(startup) && !startup.waiting).toBe(true);
		});
		expect(attempt).toBe(2);
	});

	it("never reapplies consumed persisted preferences on retry", async () => {
		const { registry } = prepareDefaultStartupFn();
		registry.set(LauncherStartupConfigAtom, {
			heroUrl: "hero.png",
			bootstrapFx: Effect.succeed({
				accent: "blue" as const,
				defaultPackageId: "built-in",
				cheatsAvailable: true,
				sound: {
					master: 100,
					music: 100,
					sfx: 100,
				},
				windowMode: "bordered" as const,
			}),
		});

		registry.mount(LauncherStartupAtom);
		await vi.waitFor(() =>
			expect(AsyncResult.isSuccess(registry.get(LauncherStartupAtom))).toBe(true),
		);
		registry.set(AccentAtom, "rose");
		registry.set(CheatAvailabilityAtom, false);
		registry.set(WindowModeAtom, "fullscreen");
		registry.set(retryLauncherStartupAtom, undefined);
		await vi.waitFor(() => {
			const startup = registry.get(LauncherStartupAtom);
			expect(AsyncResult.isSuccess(startup) && !startup.waiting).toBe(true);
		});

		expect(registry.get(AccentAtom)).toBe("rose");
		expect(registry.get(CheatAvailabilityAtom)).toBe(false);
		expect(registry.get(WindowModeAtom)).toBe("fullscreen");
	});
});
