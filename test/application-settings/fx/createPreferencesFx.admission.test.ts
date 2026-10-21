import { expect, it } from "@effect/vitest";
import { Cause, Effect, Exit } from "effect";
import { TestClock } from "effect/testing";
import { PreferenceError } from "~/application-settings/error/PreferenceError";
import { createPreferencesFx } from "~/application-settings/fx/createPreferencesFx";
import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import { PreferencesSchema } from "~/application-settings/schema/PreferencesSchema";

it.effect(
	"preserves a mixed initial read Cause without seeding memory or scheduling persistence",
	() =>
		Effect.gen(function* () {
			const cause = Cause.combine(
				Cause.combine(
					Cause.fail(new Error("Cloud GET rejected")),
					Cause.die(new Error("GET cleanup defect")),
				),
				Cause.interrupt(),
			);
			const stored = new TextEncoder().encode(
				JSON.stringify({
					sound: {
						...defaultSoundSettings,
						music: 37,
					},
					cheats: false,
					accent: "rose",
					lastPackageId: null,
				}),
			);
			let reads = 0;
			let writes = 0;
			const preferences = yield* createPreferencesFx({
				readFx: Effect.suspend(() => {
					reads += 1;
					return reads === 1 ? Effect.failCause(cause) : Effect.succeed(stored);
				}),
				writeFx: () =>
					Effect.sync(() => {
						writes += 1;
					}),
			});
			const exit = yield* Effect.exit(preferences.soundPreferences.readFx);
			expect(Exit.isFailure(exit)).toBe(true);
			if (!Exit.isFailure(exit)) throw new Error("Read failure was hidden");
			expect(exit.cause.reasons).toHaveLength(1);
			const fatal = exit.cause.reasons[0];
			if (!Cause.isDieReason(fatal) || !Cause.isCause(fatal.defect))
				throw new Error("Mixed read Cause was flattened");
			expect(fatal.defect.reasons).toMatchObject(
				cause.reasons.map(({ annotations: _, ...reason }) => reason),
			);
			expect((yield* preferences.soundPreferences.readFx).music).toBe(37);
			expect(reads).toBe(2);
			yield* TestClock.adjust(1000);
			expect(writes).toBe(0);
		}),
);

it.effect(
	"keeps mixed admission fatal, exact rejection typed and interruption intact before accepting a patch",
	() =>
		Effect.gen(function* () {
			const rejected = new Error("Account changed");
			const mixed = Cause.combine(
				Cause.combine(Cause.fail(rejected), Cause.die(new Error("Admission defect"))),
				Cause.interrupt(),
			);
			const interrupted = Cause.interrupt();
			let admission: Cause.Cause<unknown> | undefined;
			const saved: number[] = [];
			const preferences = yield* createPreferencesFx({
				readFx: Effect.succeed(null),
				readyFx: Effect.suspend(() =>
					admission === undefined ? Effect.void : Effect.failCause(admission),
				),
				writeFx: (bytes) =>
					Effect.sync(() => {
						saved.push(
							PreferencesSchema.parse(JSON.parse(new TextDecoder().decode(bytes)))
								.sound.music,
						);
					}),
			});
			const before = yield* preferences.soundPreferences.readFx;
			admission = mixed;
			const exit = yield* Effect.exit(
				preferences.soundPreferences.writeVolumeFx("music", 25),
			);
			expect(Exit.isFailure(exit)).toBe(true);
			if (!Exit.isFailure(exit)) throw new Error("Rejected patch was accepted");
			expect(exit.cause.reasons).toHaveLength(1);
			const fatal = exit.cause.reasons[0];
			if (!Cause.isDieReason(fatal) || !Cause.isCause(fatal.defect))
				throw new Error("Mixed admission Cause was flattened");
			expect(fatal.defect.reasons).toMatchObject(
				mixed.reasons.map(({ annotations: _, ...reason }) => reason),
			);
			admission = Cause.fail(rejected);
			const typed = yield* Effect.exit(
				preferences.soundPreferences.writeVolumeFx("music", 25),
			);
			expect(Exit.isFailure(typed) && typed.cause.reasons).toMatchObject([
				{
					_tag: "Fail",
					error: new PreferenceError({
						operation: "write preferences",
						cause: rejected,
					}),
				},
			]);
			admission = interrupted;
			const cancelled = yield* Effect.exit(
				preferences.soundPreferences.writeVolumeFx("music", 25),
			);
			expect(Exit.isFailure(cancelled) && cancelled.cause.reasons).toMatchObject(
				interrupted.reasons.map(({ annotations: _, ...reason }) => reason),
			);
			admission = undefined;
			expect(yield* preferences.soundPreferences.readFx).toEqual(before);
			yield* TestClock.adjust(1000);
			expect(saved).toEqual([]);
			yield* preferences.soundPreferences.writeVolumeFx("music", 50);
			yield* TestClock.adjust(1000);
			expect(saved).toEqual([
				50,
			]);
			expect((yield* preferences.soundPreferences.readFx).music).toBe(50);
		}),
);
