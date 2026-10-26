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
			let admitted = false;
			let blocked = false;
			const entered = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			const preferences = yield* createPreferencesFx({
				readFx: Effect.succeed(null),
				readyFx: Effect.gen(function* () {
					if (!admitted) return yield* Effect.fail(new Error("Account changed"));
					if (blocked) {
						yield* Deferred.succeed(entered, undefined);
						yield* Deferred.await(release);
					}
				}),
				writeFx: () => Effect.fail(new Error("Storage offline")),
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
				admitted = true;
				registry.set(setCursorSizeAtom, 32);
				yield* Effect.promise(() =>
					vi.waitFor(() => expect(registry.get(CursorSizeAtom)).toBe(32)),
				);
				registry.set(setSoundVolumeAtom, {
					channel: "music",
					volume: 25,
				});
				yield* Effect.promise(() =>
					vi.waitFor(() => {
						expect(registry.get(SoundSettingsAtom).music).toBe(25);
					}),
				);
				yield* TestClock.adjust(1000);
				expect((yield* preferences.soundPreferences.readFx).music).toBe(25);
				expect(registry.get(SoundSettingsAtom).music).toBe(25);
				expect(registry.get(SettingsCommandAtom)).toEqual({
					kind: "idle",
				});
				blocked = true;
				registry.set(setSoundVolumeAtom, {
					channel: "music",
					volume: 35,
				});
				yield* Deferred.await(entered);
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
				blocked = false;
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
				expect(yield* preferences.soundPreferences.readFx).toEqual(
					registry.get(SoundSettingsAtom),
				);
				yield* Effect.promise(() =>
					vi.waitFor(() => expect(registry.get(CursorSizeAtom)).toBe(96)),
				);
				expect(yield* preferences.cursorSizePreferences.readFx).toBe(96);
			}).pipe(
				Effect.ensuring(
					Effect.gen(function* () {
						blocked = false;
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
