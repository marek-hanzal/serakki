import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { Cause, Deferred, Effect, Exit, Fiber, SubscriptionRef } from "effect";
import { describe, expect, it } from "@effect/vitest";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { builtIn, imported } from "~test/game-catalog/fx/createGameDirectoryCatalogFx.test/fixture";

const expectCauseFn = (exit: Exit.Exit<unknown, unknown>, cause: Cause.Cause<unknown>) => {
	if (Exit.isSuccess(exit)) throw new Error("Expected nonrecoverable failure.");
	expect(exit.cause.reasons.map((reason) => reason.toJSON())).toEqual(
		cause.reasons.map((reason) => reason.toJSON()),
	);
};

describe("createGameDirectoryCatalogFx lifecycle", () => {
	it.effect(
		"retains nonrecoverable post-import reads without retrying or accepting later catalog work",
		() =>
			Effect.gen(function* () {
				for (const cause of [
					Cause.die(new Error("Catalog defect")),
					Cause.combine(
						Cause.fail(new Error("Catalog rejected")),
						Cause.die(new Error("Catalog defect")),
					),
					Cause.combine(Cause.fail(new Error("Catalog rejected")), Cause.interrupt()),
				]) {
					let listAttempts = 0;
					let imports = 0;
					const catalog = yield* createGameDirectoryCatalogFx({
						listFx: Effect.suspend(() =>
							++listAttempts === 2
								? Effect.failCause(cause)
								: Effect.succeed([
										builtIn,
									]),
						),
						importFileFx: () =>
							Effect.sync(() => {
								imports += 1;
								return imported;
							}),
					}).pipe(
						Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage),
					);
					yield* catalog.refreshFx;
					const first = yield* Effect.exit(catalog.importFileFx("/selected/game"));
					expectCauseFn(first, cause);
					const fatal = yield* SubscriptionRef.get(catalog.state);
					if (fatal.type !== "fatal") throw new Error("Expected fatal catalog state.");
					expectCauseFn(Exit.failCause(fatal.cause), cause);
					expectCauseFn(yield* Effect.exit(catalog.refreshFx), cause);
					expectCauseFn(
						yield* Effect.exit(catalog.importFileFx("/selected/game")),
						cause,
					);
					expect(listAttempts).toBe(2);
					expect(imports).toBe(1);
				}
			}),
	);

	it.effect(
		"raises a recovery-read defect rather than retaining only the original typed import rejection",
		() =>
			Effect.gen(function* () {
				const cause = Cause.die(new Error("Recovery defect"));
				const catalog = yield* createGameDirectoryCatalogFx({
					listFx: Effect.failCause(cause),
					importFileFx: () => Effect.fail(new Error("Import rejected")),
				}).pipe(Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage));
				expectCauseFn(yield* Effect.exit(catalog.importFileFx("/selected/game")), cause);
				const fatal = yield* SubscriptionRef.get(catalog.state);
				if (fatal.type !== "fatal") throw new Error("Expected fatal catalog state.");
				expectCauseFn(Exit.failCause(fatal.cause), cause);
			}),
	);

	it.effect(
		"recovers an isolated typed post-import read failure before reporting successful import",
		() =>
			Effect.gen(function* () {
				let listAttempts = 0;
				const catalog = yield* createGameDirectoryCatalogFx({
					listFx: Effect.suspend(() =>
						++listAttempts === 1
							? Effect.fail(new Error("Transient read rejection"))
							: Effect.succeed([
									imported,
								]),
					),
					importFileFx: () => Effect.succeed(imported),
				}).pipe(Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage));
				expect(yield* catalog.importFileFx("/selected/game")).toBe(imported);
				expect(yield* SubscriptionRef.get(catalog.state)).toEqual({
					type: "ready",
					games: [
						imported,
					],
				});
				expect(listAttempts).toBe(2);
			}),
	);

	it.effect("keeps the ready catalog visible while a manual refresh is pending", () =>
		Effect.gen(function* () {
			let listAttempt = 0;
			const refreshStarted = yield* Deferred.make<void>();
			const finishRefresh = yield* Deferred.make<ReadonlyArray<GameDirectoryDescriptor>>();
			const catalog = yield* createGameDirectoryCatalogFx({
				listFx: Effect.suspend(() => {
					listAttempt += 1;
					return listAttempt === 1
						? Effect.succeed([
								builtIn,
							])
						: Deferred.succeed(refreshStarted, undefined).pipe(
								Effect.andThen(Deferred.await(finishRefresh)),
							);
				}),
			}).pipe(Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage));
			yield* catalog.refreshFx;

			const refreshing = yield* catalog.refreshFx.pipe(Effect.forkChild);
			yield* Deferred.await(refreshStarted);
			expect(yield* SubscriptionRef.get(catalog.state)).toEqual({
				type: "ready",
				games: [
					builtIn,
				],
			});

			yield* Deferred.succeed(finishRefresh, [
				builtIn,
				imported,
			]);
			yield* Fiber.join(refreshing);
			expect(yield* SubscriptionRef.get(catalog.state)).toEqual({
				type: "ready",
				games: [
					builtIn,
					imported,
				],
			});
		}),
	);

	it.effect("settles a typed malformed import rejection and permits an exact retry", () =>
		Effect.gen(function* () {
			let descriptors: ReadonlyArray<GameDirectoryDescriptor> = [
				builtIn,
			];
			let attempts = 0;
			const malformed = new Error("Invalid pack: magic header mismatch.");
			const catalog = yield* createGameDirectoryCatalogFx({
				listFx: Effect.sync(() => descriptors),
				importFileFx: () =>
					Effect.suspend(() => {
						attempts += 1;
						if (attempts === 1) return Effect.fail(malformed);
						descriptors = [
							builtIn,
							imported,
						];
						return Effect.succeed(imported);
					}),
			}).pipe(Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage));

			const first = yield* Effect.exit(catalog.importFileFx("/selected/game"));
			expect(Exit.isFailure(first)).toBe(true);
			if (Exit.isFailure(first)) {
				expect(Cause.hasFails(first.cause)).toBe(true);
				expect(Cause.squash(first.cause)).toBe(malformed);
			}
			expect(yield* SubscriptionRef.get(catalog.state)).toEqual({
				type: "ready",
				games: [
					builtIn,
				],
			});

			expect(yield* catalog.importFileFx("/selected/game")).toBe(imported);
			expect(yield* SubscriptionRef.get(catalog.state)).toEqual({
				type: "ready",
				games: [
					builtIn,
					imported,
				],
			});
		}),
	);

	it.effect("keeps cards during import and joins settlement before releasing idle", () =>
		Effect.gen(function* () {
			let descriptors: ReadonlyArray<GameDirectoryDescriptor> = [
				builtIn,
			];
			const importStarted = yield* Deferred.make<void>();
			const finishImport = yield* Deferred.make<void>();
			const removeStarted = yield* Deferred.make<void>();
			const finishRemove = yield* Deferred.make<void>();
			const catalog = yield* createGameDirectoryCatalogFx({
				listFx: Effect.sync(() => descriptors),
				importFileFx: () =>
					Deferred.succeed(importStarted, undefined).pipe(
						Effect.andThen(Deferred.await(finishImport)),
						Effect.tap(() =>
							Effect.sync(() => {
								descriptors = [
									builtIn,
									imported,
								];
							}),
						),
						Effect.as(imported),
					),
				removeFx: () =>
					Deferred.succeed(removeStarted, undefined).pipe(
						Effect.andThen(Deferred.await(finishRemove)),
						Effect.tap(() =>
							Effect.sync(() => {
								descriptors = [
									builtIn,
								];
							}),
						),
					),
			}).pipe(Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage));
			yield* catalog.refreshFx;

			const importing = yield* catalog.importFileFx("/selected/game").pipe(Effect.forkChild);
			yield* Deferred.await(importStarted);
			expect(yield* SubscriptionRef.get(catalog.state)).toEqual({
				type: "ready",
				games: [
					builtIn,
				],
			});
			const idleSettled = yield* Deferred.make<void>();
			const waitingForIdle = yield* catalog.awaitIdleFx.pipe(
				Effect.andThen(Deferred.succeed(idleSettled, undefined)),
				Effect.forkChild,
			);
			yield* Effect.yieldNow;
			expect(yield* Deferred.isDone(idleSettled)).toBe(false);
			yield* Deferred.succeed(finishImport, undefined);
			expect(yield* Fiber.join(importing)).toBe(imported);
			yield* Fiber.join(waitingForIdle);
			expect(yield* Deferred.isDone(idleSettled)).toBe(true);
			expect(yield* SubscriptionRef.get(catalog.state)).toEqual({
				type: "ready",
				games: [
					builtIn,
					imported,
				],
			});

			const removing = yield* catalog.removeFx(imported.packageId).pipe(Effect.forkChild);
			yield* Deferred.await(removeStarted);
			expect(yield* SubscriptionRef.get(catalog.state)).toEqual({
				type: "loading",
			});
			yield* Deferred.succeed(finishRemove, undefined);
			expect(yield* Fiber.join(removing)).toBeUndefined();
			expect(yield* SubscriptionRef.get(catalog.state)).toEqual({
				type: "ready",
				games: [
					builtIn,
				],
			});
		}),
	);
});
