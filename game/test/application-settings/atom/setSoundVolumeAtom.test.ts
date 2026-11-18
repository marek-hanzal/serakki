import { expect, it } from "@effect/vitest";
import { Deferred, Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { SettingsCommandAtom } from "~/application-settings/atom/SettingsCommandAtom";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { setSoundVolumeAtom } from "~/application-settings/atom/setSoundVolumeAtom";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { CursorSizeAtom } from "~/application-settings/atom/CursorSizeAtom";
import { setCursorSizeAtom } from "~/application-settings/atom/setCursorSizeAtom";
import { createPreferencesFx } from "~/application-settings/fx/createPreferencesFx";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import * as AsyncResult from "effect/reactivity/AsyncResult";

it.effect(
	"projects only accepted sound and cursor changes, retains them through failed persistence and settles retired slider intents",
	() =>
		Effect.gen(function* () {
			let storageUnavailable = true;
			const entered = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			const persistFx = vi.fn(() => Effect.fail(new Error("Storage offline")));
			const preferences = yield* createPreferencesFx({
				readFx: Effect.gen(function* () {
					if (storageUnavailable) return yield* Effect.fail(new Error("Storage offline"));
					yield* Deferred.succeed(entered, undefined);
					yield* Deferred.await(release);
					return null;
				}),
				writeFx: persistFx,
			});
			yield* RendererRuntime.installFx(
				Layer.merge(
					Layer.succeed(SoundPreferences, preferences.soundPreferences),
					Layer.succeed(CursorSizePreferences, preferences.cursorSizePreferences),
				),
			);
			RendererRuntime.runSync(Effect.void);
			const registry = RendererAtomRegistry;
			const unmountFn = registry.mount(setSoundVolumeAtom);
			const unmountCursorFn = registry.mount(setCursorSizeAtom);
			return yield* Effect.gen(function* () {
				registry.set(setSoundVolumeAtom, {
					channel: "music",
					volume: 25,
				});
				yield* Effect.promise(() =>
					vi.waitFor(() => {
						expect(AsyncResult.isFailure(registry.get(setSoundVolumeAtom))).toBe(true);
					}),
				);
				expect(registry.get(SoundSettingsAtom)).toEqual(defaultSoundSettings);
				storageUnavailable = false;
				registry.set(setSoundVolumeAtom, {
					channel: "music",
					volume: 35,
				});
				yield* Deferred.await(entered);
				expect(registry.get(SoundSettingsAtom)).toEqual(defaultSoundSettings);
				registry.set(setSoundVolumeAtom, {
					channel: "music",
					volume: 50,
				});
				registry.set(setSoundVolumeAtom, {
					channel: "sfx",
					volume: 40,
				});
				registry.set(setCursorSizeAtom, 64);
				registry.set(setCursorSizeAtom, 32);
				registry.set(setCursorSizeAtom, 96);
				yield* Effect.yieldNow;
				unmountFn();
				unmountCursorFn();
				yield* Deferred.succeed(release, undefined);
				yield* Effect.promise(() =>
					vi.waitFor(() => {
						expect(registry.get(SoundSettingsAtom)).toEqual({
							...defaultSoundSettings,
							music: 50,
							sfx: 40,
						});
					}),
				);
				yield* Effect.promise(() =>
					vi.waitFor(() => expect(registry.get(CursorSizeAtom)).toBe(96)),
				);
				yield* TestClock.adjust(1000);
				expect(persistFx).toHaveBeenCalledOnce();
				expect(yield* preferences.soundPreferences.readFx).toEqual({
					...defaultSoundSettings,
					music: 50,
					sfx: 40,
				});
				expect(registry.get(SoundSettingsAtom).music).toBe(50);
				expect(yield* preferences.cursorSizePreferences.readFx).toBe(96);
				expect(registry.get(CursorSizeAtom)).toBe(96);
				expect(registry.get(SettingsCommandAtom)).toEqual({
					kind: "idle",
				});
			}).pipe(
				Effect.ensuring(
					Effect.gen(function* () {
						yield* Deferred.succeed(release, undefined);
						unmountFn();
						unmountCursorFn();
						yield* Effect.promise(() => RendererRuntime.dispose());
						registry.dispose();
					}),
				),
			);
		}),
);
