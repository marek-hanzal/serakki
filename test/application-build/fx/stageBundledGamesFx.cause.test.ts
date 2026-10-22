import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber, FileSystem, Path, PlatformError } from "effect";
import { stageBundledGamesFx } from "~/application-build/fx/stageBundledGamesFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

for (const phase of [
	"remove",
	"reset",
] as const) {
	it.effect(`preserves both complete Causes and joins cancelled bundle cleanup at ${phase}`, () =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem;
			const path = yield* Path.Path;
			const root = yield* fs.makeTempDirectoryScoped();
			const source = yield* writeTestGameDirectoryFx(
				path.join(root, "source"),
				testGameDirectoryConfig,
			);
			const sourcePack = yield* fs.readFile(path.join(source, "pack.json"));
			const outputDirectory = path.join(root, "distribution");
			const workFailure = PlatformError.systemError({
				_tag: "PermissionDenied",
				module: "FileSystem",
				method: "rename",
			});
			const cleanupFailure = PlatformError.systemError({
				_tag: "PermissionDenied",
				module: "FileSystem",
				method: phase === "remove" ? "remove" : "makeDirectory",
			});
			const workDefect = new Error("Bundle publication defect.");
			const cleanupDefect = new Error("Bundle cleanup defect.");
			const workCause = Cause.combine(Cause.fail(workFailure), Cause.die(workDefect));
			const cleanupCause = Cause.combine(
				Cause.combine(Cause.fail(cleanupFailure), Cause.die(cleanupDefect)),
				Cause.interrupt(872),
			);
			const entered = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			const cleanupFx = Deferred.succeed(entered, undefined).pipe(
				Effect.andThen(Deferred.await(release)),
				Effect.andThen(Effect.failCause(cleanupCause)),
			);
			const events: string[] = [];
			let failed = false;
			const fiber = yield* Effect.forkChild(
				stageBundledGamesFx({
					source,
					outputDirectory,
				}).pipe(
					Effect.provideService(FileSystem.FileSystem, {
						...fs,
						rename: (from, to) =>
							to === path.join(outputDirectory, "default")
								? Effect.sync(() => {
										failed = true;
										events.push("publication");
									}).pipe(Effect.andThen(Effect.failCause(workCause)))
								: fs.rename(from, to),
						remove: (target, options) =>
							failed && target === outputDirectory
								? Effect.sync(() => events.push("remove")).pipe(
										Effect.andThen(
											phase === "remove"
												? cleanupFx
												: fs.remove(target, options),
										),
									)
								: fs.remove(target, options),
						makeDirectory: (target, options) =>
							failed && target === outputDirectory
								? Effect.sync(() => events.push("reset")).pipe(
										Effect.andThen(
											phase === "reset"
												? cleanupFx
												: fs.makeDirectory(target, options),
										),
									)
								: fs.makeDirectory(target, options),
					}),
				),
			);
			try {
				yield* Deferred.await(entered);
				const cancellation = yield* Effect.forkChild(Fiber.interruptAs(fiber, 873));
				yield* Effect.promise(() => setImmediate());
				expect(fiber.pollUnsafe()).toBeUndefined();
				expect(cancellation.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(cancellation);
				const exit = yield* Fiber.await(fiber);
				if (!Exit.isFailure(exit))
					throw new Error("Failed bundle cleanup reported success.");
				const failures = exit.cause.reasons.filter(Cause.isFailReason);
				expect(failures).toHaveLength(2);
				expect(failures[0]?.error).toBe(workFailure);
				expect(failures[1]?.error).toBe(cleanupFailure);
				const defects = exit.cause.reasons.filter(Cause.isDieReason);
				expect(defects).toHaveLength(2);
				expect(defects[0]?.defect).toBe(workDefect);
				expect(defects[1]?.defect).toBe(cleanupDefect);
				const interrupts = exit.cause.reasons.filter(Cause.isInterruptReason);
				expect(interrupts.some(({ fiberId }) => fiberId === 872)).toBe(true);
				expect(interrupts.some(({ fiberId }) => fiberId === 873)).toBe(true);
				expect(events).toEqual(
					phase === "remove"
						? [
								"publication",
								"remove",
							]
						: [
								"publication",
								"remove",
								"reset",
							],
				);
				if (phase === "remove")
					expect(yield* fs.readDirectory(outputDirectory)).toEqual([
						".bundle.pending",
					]);
				else expect(yield* fs.exists(outputDirectory)).toBe(false);
				expect(yield* fs.readFile(path.join(source, "pack.json"))).toEqual(sourcePack);
			} finally {
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.await(fiber);
			}
		}).pipe(Effect.provide(NodeServices.layer)),
	);
}
