// @vitest-environment jsdom
import { Cause, Effect, Exit, Layer, Scope } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { CheatAvailabilityAtom } from "~/settings/atom/CheatAvailabilityAtom";
import { SoundSettingsAtom } from "~/settings/atom/SoundSettingsAtom";
import { TestPlayerPreferences } from "~test/support/TestPlayerPreferences";
import { createPreferencesFx } from "~/settings/fx/createPreferencesFx";
import { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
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
			const stored = PlayerPreferencesSchema.parse({
				sound: {
					master: 80,
					music: 37,
					sfx: 40,
				},
				cheats: true,
				lastPackageId: null,
			});
			const readSnapshotFn = vi.fn(() => new TextEncoder().encode(JSON.stringify(stored)));
			const writeSnapshotFn = vi.fn();
			const preferences = await Effect.runPromise(
				createPreferencesFx({
					schema: PlayerPreferencesSchema,
					readFx: Effect.sync(readSnapshotFn),
					writeFx: () => Effect.sync(writeSnapshotFn),
				}).pipe(Effect.provideService(Scope.Scope, scope)),
			);
			const { registry, updatePreferencesFn, readPreferencesFn } = prepareDefaultStartupFn();
			const unavailable = new Error("Preferences request failed");
			let available = false;
			readPreferencesFn.mockImplementation(() =>
				available ? Effect.runPromise(preferences.readFx) : Promise.reject(unavailable),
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
			expect((await Effect.runPromise(preferences.readFx)).sound).toEqual(stored.sound);

			available = true;
			registry.set(retryLauncherStartupAtom, undefined);
			await vi.waitFor(() => {
				const startup = registry.get(LauncherStartupAtom);
				expect(AsyncResult.isSuccess(startup) && !startup.waiting).toBe(true);
				if (AsyncResult.isSuccess(startup))
					expect(startup.value).toEqual({
						defaultPackageId: null,
					});
			});
			expect(registry.get(SoundSettingsAtom)).toEqual(stored.sound);
			expect(registry.get(CheatAvailabilityAtom)).toBe(stored.cheats);
			// The rejected read failed its attempt before the queued read; Retry reads sound and cheats.
			expect(readPreferencesFn).toHaveBeenCalledTimes(3);
			expect(updatePreferencesFn).not.toHaveBeenCalled();
			expect(writeSnapshotFn).not.toHaveBeenCalled();
		} finally {
			await Effect.runPromise(Scope.close(scope, Exit.void));
		}
	});

	it("joins duplicate retry requests without restarting the active attempt", async () => {
		const { registry, readPreferencesFn } = prepareDefaultStartupFn();
		const retryGate = Promise.withResolvers<typeof TestPlayerPreferences>();
		readPreferencesFn
			.mockRejectedValueOnce(new Error("first failed"))
			.mockReturnValue(retryGate.promise);

		registry.mount(LauncherStartupAtom);
		await vi.waitFor(() =>
			expect(AsyncResult.isFailure(registry.get(LauncherStartupAtom))).toBe(true),
		);
		registry.set(retryLauncherStartupAtom, undefined);
		registry.set(retryLauncherStartupAtom, undefined);
		await vi.waitFor(() => {
			expect(registry.get(LauncherStartupAtom).waiting).toBe(true);
			// One client serializes reads: the retry's first read holds the second.
			expect(readPreferencesFn).toHaveBeenCalledTimes(2);
		});

		retryGate.resolve(TestPlayerPreferences);
		await vi.waitFor(() => {
			const startup = registry.get(LauncherStartupAtom);
			expect(AsyncResult.isSuccess(startup) && !startup.waiting).toBe(true);
		});
		expect(readPreferencesFn).toHaveBeenCalledTimes(3);
	});

	it("never reapplies consumed persisted preferences on retry", async () => {
		const { registry, readPreferencesFn } = prepareDefaultStartupFn();
		readPreferencesFn.mockResolvedValue({
			...TestPlayerPreferences,
			cheats: true,
		});
		const readModeFn = vi.spyOn(readTestRendererApiFn().window, "readModeFn");

		registry.mount(LauncherStartupAtom);
		await vi.waitFor(() =>
			expect(AsyncResult.isSuccess(registry.get(LauncherStartupAtom))).toBe(true),
		);
		expect(registry.get(CheatAvailabilityAtom)).toBe(true);
		expect(registry.get(WindowModeAtom)).toBe("bordered");
		registry.set(CheatAvailabilityAtom, false);
		registry.set(WindowModeAtom, "fullscreen");
		registry.set(retryLauncherStartupAtom, undefined);
		await vi.waitFor(() => {
			const startup = registry.get(LauncherStartupAtom);
			expect(AsyncResult.isSuccess(startup) && !startup.waiting).toBe(true);
		});
		expect(registry.get(CheatAvailabilityAtom)).toBe(false);
		expect(registry.get(WindowModeAtom)).toBe("fullscreen");
		expect(readPreferencesFn).toHaveBeenCalledTimes(4);
		expect(readModeFn).toHaveBeenCalledTimes(2);
	});
});
