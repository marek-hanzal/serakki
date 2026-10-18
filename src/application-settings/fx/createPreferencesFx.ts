import { Effect, Semaphore } from "effect";
import { PreferencesSchema } from "~/application-settings/schema/PreferencesSchema";
import { defaultSoundSettings } from "~/application-settings/type/SoundSettings";
import { PreferenceError } from "~/application-settings/error/PreferenceError";
import type { AppearancePreferences } from "~/application-settings/service/AppearancePreferences";
import type { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import type { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import type { LauncherPreferences } from "~/installed-game/service/LauncherPreferences";
import { persistSnapshotFx } from "~/snapshot-persistence/fx/persistSnapshotFx";

export namespace createPreferencesFx {
	export interface Props extends persistSnapshotFx.Target {
		readonly readFx: Effect.Effect<Uint8Array | null, unknown>;
		readonly readyFx?: Effect.Effect<void, unknown>;
	}
	export interface Output {
		readonly appearancePreferences: AppearancePreferences;
		readonly cheatPreferences: CheatAvailabilityPreferences;
		readonly soundPreferences: SoundPreferences;
		readonly launcherPreferences: LauncherPreferences;
	}
}

const maxPreferenceBytes = 16 * 1_024;

/** One host owns the lazy snapshot; accepted patches settle before the next operation. */
export const createPreferencesFx = Effect.fn("createPreferencesFx")(function* ({
	readFx,
	writeFx,
	readyFx = Effect.void,
}: createPreferencesFx.Props) {
	const gate = yield* Semaphore.make(1);
	const defaults = PreferencesSchema.parse({
		sound: defaultSoundSettings,
		cheats: false,
		accent: "rose",
		lastPackageId: null,
	});
	let current: PreferencesSchema.Type | undefined;
	const loadFx = Effect.gen(function* () {
		if (current !== undefined) return current;
		const bytes = yield* readFx;
		if (bytes !== null && bytes.byteLength > maxPreferenceBytes)
			return yield* Effect.fail(new Error("Stored preferences exceed their byte limit."));
		// Invalid content uses defaults; transport failures never seed memory.
		current =
			bytes === null
				? defaults
				: yield* Effect.try(() =>
						PreferencesSchema.parse(JSON.parse(new TextDecoder().decode(bytes))),
					).pipe(Effect.catch(() => Effect.succeed(defaults)));
		return current;
	});
	const readValueFx = <Value>(selectFn: (snapshot: PreferencesSchema.Type) => Value) =>
		gate
			.withPermits(1)(readyFx.pipe(Effect.andThen(loadFx), Effect.map(selectFn)))
			.pipe(
				Effect.mapError(
					(cause) =>
						new PreferenceError({
							operation: "read preferences",
							cause,
						}),
				),
			);
	const updateFx = (patchFn: (snapshot: PreferencesSchema.Type) => PreferencesSchema.Type) =>
		gate
			.withPermits(1)(
				Effect.uninterruptible(
					Effect.gen(function* () {
						yield* readyFx;
						const previous = yield* loadFx;
						const next = yield* Effect.try(() =>
							PreferencesSchema.parse(patchFn(previous)),
						);
						// Schema-normalized JSON is compared only after earlier writes have settled.
						if (JSON.stringify(previous) === JSON.stringify(next)) return;
						yield* persistSnapshotFx(next, {
							writeFx: (bytes) =>
								bytes.byteLength > maxPreferenceBytes
									? Effect.fail(new Error("Preferences exceed their byte limit."))
									: writeFx(bytes),
						});
						// Failed writes cannot become part of a later, unrelated preference patch.
						current = next;
					}),
				),
			)
			.pipe(
				Effect.mapError(
					(cause) =>
						new PreferenceError({
							operation: "write preferences",
							cause,
						}),
				),
			);
	return {
		appearancePreferences: {
			readAccentFx: readValueFx((snapshot) => snapshot.accent),
			writeAccentFx: (accent) =>
				updateFx((snapshot) => ({
					...snapshot,
					accent,
				})),
		},
		cheatPreferences: {
			readFx: readValueFx((snapshot) => snapshot.cheats),
			writeFx: (cheats) =>
				updateFx((snapshot) => ({
					...snapshot,
					cheats,
				})),
		},
		soundPreferences: {
			readFx: readValueFx((snapshot) => ({
				...snapshot.sound,
			})),
			writeVolumeFx: (channel, volume) =>
				updateFx((snapshot) => ({
					...snapshot,
					sound: {
						...snapshot.sound,
						[channel]: volume,
					},
				})),
		},
		launcherPreferences: {
			readLastPackageIdFx: readValueFx((snapshot) => snapshot.lastPackageId),
			writeLastPackageIdFx: (lastPackageId) =>
				updateFx((snapshot) => ({
					...snapshot,
					lastPackageId,
				})),
		},
	} satisfies createPreferencesFx.Output;
});
