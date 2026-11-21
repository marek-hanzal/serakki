import { expect, it } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { TestClock } from "effect/testing";
import { createPreferencesFx } from "~/settings/fx/createPreferencesFx";
import { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";

it.effect(
	"retains a background persistence Cause when the last flush succeeds and still retires other owners",
	() =>
		Effect.gen(function* () {
			const scope = yield* Scope.make();
			let lowerClosed = false;
			yield* Scope.addFinalizer(
				scope,
				Effect.sync(() => {
					lowerClosed = true;
				}),
			);
			const cause = Cause.combine(
				Cause.combine(
					Cause.fail(new Error("PUT failed")),
					Cause.die(new Error("PUT defect")),
				),
				Cause.interrupt(),
			);
			const attempts: number[] = [];
			const preferences = yield* createPreferencesFx({
				schema: PlayerPreferencesSchema,
				readFx: Effect.succeed(null),
				writeFx: (bytes) =>
					Effect.suspend(() => {
						attempts.push(
							PlayerPreferencesSchema.parse(
								JSON.parse(new TextDecoder().decode(bytes)),
							).sound.music,
						);
						return attempts.length === 1 ? Effect.failCause(cause) : Effect.void;
					}),
			}).pipe(Scope.provide(scope));
			yield* preferences.updateFx({
				sound: {
					music: 25,
				},
			});
			yield* TestClock.adjust(1000);
			yield* preferences.updateFx({
				sound: {
					music: 50,
				},
			});
			const exit = yield* Effect.exit(Scope.close(scope, Exit.void));
			expect(attempts).toEqual([
				25,
				50,
			]);
			expect(lowerClosed).toBe(true);
			expect(Exit.isFailure(exit)).toBe(true);
			if (!Exit.isFailure(exit)) throw new Error("Background persistence Cause was lost");
			expect(exit.cause.reasons).toHaveLength(1);
			const reason = exit.cause.reasons[0];
			if (!Cause.isDieReason(reason) || !Cause.isCause(reason.defect))
				throw new Error("Missing complete persistence Cause");
			expect(reason.defect.reasons).toMatchObject(
				cause.reasons.map(({ annotations: _, ...reason }) => reason),
			);
			yield* TestClock.adjust(10000);
			expect(attempts).toHaveLength(2);
			expect(
				(yield* Effect.result(
					preferences.updateFx({
						sound: {
							music: 60,
						},
					}),
				))._tag,
			).toBe("Failure");
		}),
);

it.effect(
	"retains in-flight writer interruption and a failed last flush while close still drains every owner",
	() =>
		Effect.gen(function* () {
			const scope = yield* Scope.make();
			const entered = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			let lowerClosed = false;
			yield* Scope.addFinalizer(
				scope,
				Effect.sync(() => {
					lowerClosed = true;
				}),
			);
			const interrupted = Cause.interrupt();
			const final = Cause.combine(
				Cause.combine(
					Cause.fail(new Error("Last PUT rejected")),
					Cause.die(new Error("Last PUT defect")),
				),
				Cause.interrupt(),
			);
			const attempts: number[] = [];
			const preferences = yield* createPreferencesFx({
				schema: PlayerPreferencesSchema,
				readFx: Effect.succeed(null),
				writeFx: (bytes) =>
					Effect.gen(function* () {
						attempts.push(
							PlayerPreferencesSchema.parse(
								JSON.parse(new TextDecoder().decode(bytes)),
							).sound.music,
						);
						if (attempts.length === 1) {
							yield* Deferred.succeed(entered, undefined);
							yield* Deferred.await(release);
							return yield* Effect.failCause(interrupted);
						}
						return yield* Effect.failCause(final);
					}),
			}).pipe(Scope.provide(scope));
			return yield* Effect.gen(function* () {
				yield* preferences.updateFx({
					sound: {
						music: 25,
					},
				});
				const advancing = yield* Effect.forkChild(TestClock.adjust(1000));
				yield* Deferred.await(entered);
				yield* preferences.updateFx({
					sound: {
						music: 50,
					},
				});
				const closing = yield* Effect.forkChild(Effect.exit(Scope.close(scope, Exit.void)));
				yield* Effect.yieldNow;
				expect(closing.pollUnsafe()).toBeUndefined();
				expect(
					(yield* Effect.result(
						preferences.updateFx({
							sound: {
								music: 60,
							},
						}),
					))._tag,
				).toBe("Failure");
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(advancing);
				const exit = yield* Fiber.join(closing);
				expect(attempts).toEqual([
					25,
					50,
				]);
				expect(lowerClosed).toBe(true);
				expect(Exit.isFailure(exit)).toBe(true);
				if (!Exit.isFailure(exit))
					throw new Error("Persistence Causes were hidden by final cleanup");
				const defects = exit.cause.reasons.filter(Cause.isDieReason);
				expect(defects).toHaveLength(2);
				for (const [index, expected] of [
					interrupted,
					final,
				].entries()) {
					const reason = defects[index];
					if (reason === undefined || !Cause.isCause(reason.defect))
						throw new Error("Missing complete persistence Cause");
					expect(reason.defect.reasons).toMatchObject(
						expected.reasons.map(({ annotations: _, ...reason }) => reason),
					);
				}
				yield* TestClock.adjust(10000);
				expect(attempts).toHaveLength(2);
			}).pipe(
				Effect.ensuring(
					Deferred.succeed(release, undefined).pipe(
						Effect.andThen(Scope.close(scope, Exit.void)),
					),
				),
			);
		}),
);
