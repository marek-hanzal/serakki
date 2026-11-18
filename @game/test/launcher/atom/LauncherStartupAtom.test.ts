// @vitest-environment jsdom
import { Cause, Effect, Exit, Layer, Scope } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { AccentAtom } from "~/application-settings/atom/AccentAtom";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { createPreferencesFx } from "~/application-settings/fx/createPreferencesFx";
import { PreferencesSchema } from "~/application-settings/schema/PreferencesSchema";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { retryLauncherStartupAtom } from "~/launcher/atom/retryLauncherStartupAtom";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import { createElectronWindowModePreferencesFx } from "~/window-mode/fx/createElectronWindowModePreferencesFx";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import {
	LauncherStartupHostLayer,
	prepareDefaultStartupFn,
} from "./LauncherStartupAtom.test/fixture";

vi.mock("~/launcher/fx/prepareLauncherHeroFx", () => ({
	prepareLauncherHeroFx: ({ fallbackUrl }: { fallbackUrl: string }) =>
		Effect.succeed({
			url: fallbackUrl,
		}),
}));

beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.merge(
				LauncherStartupHostLayer,
				Layer.effect(
					WindowModePreferences,
					createElectronWindowModePreferencesFx(() => readTestRendererApiFn().window),
				),
			),
		),
	),
);
afterAll(() => RendererRuntime.dispose());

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
			const { registry, writeSoundFn, readSoundFn } = prepareDefaultStartupFn();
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
			expect(writeSoundFn).not.toHaveBeenCalled();
			expect(writeSnapshotFn).not.toHaveBeenCalled();
		} finally {
			await Effect.runPromise(Scope.close(scope, Exit.void));
		}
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
