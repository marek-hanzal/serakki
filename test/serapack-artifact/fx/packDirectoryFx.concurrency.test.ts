import * as NodeServices from "@effect/platform-node/NodeServices";
import { Deferred, Effect, Fiber, FileSystem, Path } from "effect";
import { expect, it } from "@effect/vitest";

import { packDirectoryFx } from "~/serapack-artifact/fx/packDirectoryFx";
import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";
import { avif, writeGameProjectFixtureFx } from "./packDirectoryFx.test/gameProjectFixture";

it.effect(
	"bounds resource work while keeping archive identity order independent of completion",
	() =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			for (const uid of [
				"extra-a",
				"extra-b",
			]) {
				yield* fs.writeFile(path.join(input, "image", `${uid}.avif`), avif);
				yield* fs.writeFileString(
					path.join(input, "image", `${uid}.json`),
					JSON.stringify({
						title: uid,
					}),
				);
			}
			const baseline = yield* packDirectoryFx({
				input,
			});
			const expected = yield* fs.readFile(baseline.serapack);
			const fourStarted = yield* Deferred.make<void>();
			const releaseBatch = yield* Deferred.make<void>();
			const releaseFirst = yield* Deferred.make<void>();
			const fifthFinished = yield* Deferred.make<void>();
			let started = 0;
			let active = 0;
			let maximumActive = 0;
			const completed: number[] = [];
			const building = yield* packDirectoryFx({
				input,
			}).pipe(
				Effect.provideService(FileSystem.FileSystem, {
					...fs,
					copyFile: (source, target) =>
						Effect.gen(function* () {
							const index = started++;
							active += 1;
							maximumActive = Math.max(maximumActive, active);
							if (started === 4) yield* Deferred.succeed(fourStarted, undefined);
							yield* Deferred.await(releaseBatch);
							if (index === 0) yield* Deferred.await(releaseFirst);
							yield* fs.copyFile(source, target);
							completed.push(index);
							active -= 1;
							if (index === 4) yield* Deferred.succeed(fifthFinished, undefined);
						}),
				}),
				Effect.forkChild,
			);
			yield* Effect.gen(function* () {
				yield* Deferred.await(fourStarted);
				expect(started).toBe(4);
				yield* Deferred.succeed(releaseBatch, undefined);
				yield* Deferred.await(fifthFinished);
				expect(completed).not.toContain(0);
				yield* Deferred.succeed(releaseFirst, undefined);
				const result = yield* Fiber.join(building);
				expect(maximumActive).toBe(4);
				expect(yield* fs.readFile(result.serapack)).toEqual(expected);
				expect((yield* readSerapackFileLayoutFx(result.serapack)).contentHash).toBe(
					result.contentHash,
				);
			}).pipe(
				Effect.ensuring(
					Effect.gen(function* () {
						yield* Deferred.succeed(releaseBatch, undefined);
						yield* Deferred.succeed(releaseFirst, undefined);
						yield* Fiber.await(building);
					}),
				),
			);
		}).pipe(Effect.provide(NodeServices.layer)),
);

it.effect(
	"joins accepted resource writes before a failed build removes its staging directory",
	() =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const input = yield* writeGameProjectFixtureFx();
			yield* fs.writeFile(path.join(input, "image", "extra.avif"), avif);
			yield* fs.writeFileString(
				path.join(input, "image", "extra.json"),
				JSON.stringify({
					title: "Extra",
				}),
			);
			const previous = yield* packDirectoryFx({
				input,
			});
			const expected = yield* fs.readFile(previous.serapack);
			const fourStarted = yield* Deferred.make<void>();
			const failFirst = yield* Deferred.make<void>();
			const firstFailed = yield* Deferred.make<void>();
			const releaseWrites = yield* Deferred.make<void>();
			let started = 0;
			let pending = 0;
			let cleanupWithPendingWrites = false;
			const building = yield* packDirectoryFx({
				input,
			}).pipe(
				Effect.provideService(FileSystem.FileSystem, {
					...fs,
					copyFile: (source, target) =>
						Effect.gen(function* () {
							const index = started++;
							if (index !== 0) pending += 1;
							if (started === 4) yield* Deferred.succeed(fourStarted, undefined);
							if (index === 0) {
								yield* Deferred.await(failFirst);
								return yield* fs
									.copyFile(path.join(input, "missing.avif"), target)
									.pipe(
										Effect.onExit(() =>
											Deferred.succeed(firstFailed, undefined),
										),
									);
							}
							yield* Deferred.await(releaseWrites);
							yield* fs.copyFile(source, target);
							pending -= 1;
						}),
					remove: (target, options) =>
						Effect.gen(function* () {
							if (path.basename(target).startsWith(".serapack-build."))
								cleanupWithPendingWrites ||= pending !== 0;
							return yield* fs.remove(target, options);
						}),
				}),
				Effect.result,
				Effect.forkChild,
			);
			yield* Effect.gen(function* () {
				yield* Deferred.await(fourStarted);
				yield* Deferred.succeed(failFirst, undefined);
				yield* Deferred.await(firstFailed);
				yield* Effect.yieldNow;
				expect(pending).toBe(3);
				yield* Deferred.succeed(releaseWrites, undefined);
				expect(yield* Fiber.join(building)).toMatchObject({
					_tag: "Failure",
				});
				expect(pending).toBe(0);
				expect(cleanupWithPendingWrites).toBe(false);
				expect(yield* fs.readFile(previous.serapack)).toEqual(expected);
				expect(
					(yield* fs.readDirectory(input)).some((name) =>
						name.startsWith(".serapack-build."),
					),
				).toBe(false);
			}).pipe(
				Effect.ensuring(
					Effect.gen(function* () {
						yield* Deferred.succeed(failFirst, undefined);
						yield* Deferred.succeed(releaseWrites, undefined);
						yield* Fiber.await(building);
					}),
				),
			);
		}).pipe(Effect.provide(NodeServices.layer)),
);
