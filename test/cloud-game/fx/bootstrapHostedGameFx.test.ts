import { expect, it } from "@effect/vitest";
import { Cause, Effect, Exit } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { vi } from "vitest";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { createPreferencesFx } from "~/application-settings/fx/createPreferencesFx";
import { PreferencesSchema } from "~/application-settings/schema/PreferencesSchema";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { bootstrapHostedGameFx } from "~/cloud-game/fx/bootstrapHostedGameFx";

it.effect(
	"rejects a failed initial read without publishing defaults, then hydrates both projections from the accepted snapshot",
	() =>
		Effect.gen(function* () {
			const stored = PreferencesSchema.parse({
				sound: {
					master: 80,
					music: 37,
					sfx: 40,
				},
				cheats: true,
				accent: "rose",
				lastPackageId: null,
			});
			const unavailable = new Error("Storage temporarily unavailable");
			const readFn = vi
				.fn<() => Promise<Uint8Array>>()
				.mockRejectedValueOnce(unavailable)
				.mockResolvedValue(new TextEncoder().encode(JSON.stringify(stored)));
			const writeFn = vi.fn();
			const preferences = yield* createPreferencesFx({
				readFx: Effect.tryPromise({
					try: readFn,
					catch: (cause) => cause,
				}),
				writeFx: () => Effect.sync(writeFn),
			});
			const registry = yield* Effect.acquireRelease(
				Effect.sync(() => AtomRegistry.make()),
				(registry) => Effect.sync(() => registry.dispose()),
			);
			const previousSound = {
				master: 60,
				music: 20,
				sfx: 15,
			};
			registry.set(SoundSettingsAtom, previousSound);
			const bootstrapFx = bootstrapHostedGameFx().pipe(
				Effect.provideService(SoundPreferences, preferences.soundPreferences),
				Effect.provideService(CheatAvailabilityPreferences, preferences.cheatPreferences),
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
			);

			const failed = yield* Effect.exit(bootstrapFx);
			expect(Exit.isFailure(failed)).toBe(true);
			if (Exit.isFailure(failed))
				expect(Cause.squash(failed.cause)).toMatchObject({
					operation: "read preferences",
					cause: unavailable,
				});
			expect(readFn).toHaveBeenCalledTimes(1);
			expect(registry.get(SoundSettingsAtom)).toEqual(previousSound);
			expect(registry.get(CheatAvailabilityAtom)).toBe(false);

			yield* bootstrapFx;
			expect(readFn).toHaveBeenCalledTimes(2);
			expect(registry.get(SoundSettingsAtom)).toEqual(stored.sound);
			expect(registry.get(SoundSettingsAtom)).toEqual(
				yield* preferences.soundPreferences.readFx,
			);
			expect(registry.get(CheatAvailabilityAtom)).toBe(stored.cheats);
			expect(registry.get(CheatAvailabilityAtom)).toBe(
				yield* preferences.cheatPreferences.readFx,
			);
			expect(readFn).toHaveBeenCalledTimes(2);
			expect(writeFn).not.toHaveBeenCalled();
		}),
);
