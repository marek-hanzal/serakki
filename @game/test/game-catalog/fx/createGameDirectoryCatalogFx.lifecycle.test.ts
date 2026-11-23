import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { Cause, Deferred, Effect, Exit, Fiber, SubscriptionRef } from "effect";
import { describe, expect, it } from "@effect/vitest";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { builtIn, imported } from "~test/game-catalog/fx/createGameDirectoryCatalogFx.test/fixture";

describe("createGameDirectoryCatalogFx lifecycle", () => {
	it.effect(
		"re-lists after every operation and returns the operation's own result or failure",
		() =>
			Effect.gen(function* () {
				let descriptors: readonly GameDirectoryDescriptor.Listed[] = [
					builtIn,
				];
				const listFailure = new Error("Catalog read rejected");
				let listFails = false;
				let attempts = 0;
				const malformed = new Error("Invalid pack: magic header mismatch.");
				const catalog = yield* createGameDirectoryCatalogFx().pipe(
					Effect.provideService(GameDirectoryStorage, {
						...UnusedGameDirectoryStorage,
						listFx: Effect.suspend(() =>
							listFails ? Effect.fail(listFailure) : Effect.succeed(descriptors),
						),
						importFx: () =>
							Effect.suspend(() => {
								attempts += 1;
								if (attempts === 1) return Effect.fail(malformed);
								descriptors = [
									builtIn,
									imported,
								];
								return Effect.succeed(imported);
							}),
					}),
				);

				const rejected = yield* Effect.exit(catalog.importFileFx("/selected/game"));
				expect(Exit.isFailure(rejected) && Cause.squash(rejected.cause)).toBe(malformed);
				expect(yield* SubscriptionRef.get(catalog.state)).toEqual({
					type: "ready",
					games: [
						builtIn,
					],
				});

				listFails = true;
				expect(yield* catalog.importFileFx("/selected/game")).toBe(imported);
				expect(yield* SubscriptionRef.get(catalog.state)).toEqual({
					type: "failed",
					error: listFailure,
				});

				listFails = false;
				yield* catalog.refreshFx;
				expect(yield* SubscriptionRef.get(catalog.state)).toEqual({
					type: "ready",
					games: [
						builtIn,
						imported,
					],
				});
			}),
	);

	it.effect("keeps cards during import and removal and joins settlement before releasing idle", () =>
		Effect.gen(function* () {
			let descriptors: readonly GameDirectoryDescriptor.Listed[] = [
				builtIn,
			];
			const importStarted = yield* Deferred.make<void>();
			const finishImport = yield* Deferred.make<void>();
			const removeStarted = yield* Deferred.make<void>();
			const finishRemove = yield* Deferred.make<void>();
			const catalog = yield* createGameDirectoryCatalogFx().pipe(
				Effect.provideService(GameDirectoryStorage, {
					...UnusedGameDirectoryStorage,
					listFx: Effect.sync(() => descriptors),
					importFx: () =>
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
				}),
			);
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
				type: "ready",
				games: [
					builtIn,
					imported,
				],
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
