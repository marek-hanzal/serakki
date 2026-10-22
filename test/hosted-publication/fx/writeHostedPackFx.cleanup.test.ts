import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber, FileSystem, Path, PlatformError } from "effect";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { writeHostedPackFx } from "~/hosted-publication/fx/writeHostedPackFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

const createFixtureFx = Effect.fn(function* () {
	const fs = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const root = yield* fs.makeTempDirectoryScoped();
	const input = yield* writeTestGameDirectoryFx(
		path.join(root, "build"),
		testGameDirectoryConfig,
	);
	const directory = yield* readGameDirectoryFx({
		input,
	});
	const props = {
		directory,
		baseUrl: "https://packs.example.test",
		outputDirectory: path.join(root, "public"),
	};
	return {
		fs,
		path,
		input,
		props,
		manifest: path.join(
			props.outputDirectory,
			encodeGameProjectFileStemFn(directory.packageId),
			"pack.json",
		),
	};
});

it.effect(
	"reports failed staging cleanup after publishing exact bytes without inventing rollback",
	() =>
		Effect.gen(function* () {
			const f = yield* createFixtureFx();
			const failure = PlatformError.systemError({
				_tag: "PermissionDenied",
				module: "FileSystem",
				method: "remove",
			});
			const attempts: string[] = [];
			const exit = yield* Effect.exit(
				writeHostedPackFx(f.props).pipe(
					Effect.provideService(FileSystem.FileSystem, {
						...f.fs,
						remove: (target) =>
							Effect.sync(() => attempts.push(target)).pipe(
								Effect.andThen(Effect.fail(failure)),
							),
					}),
				),
			);
			if (!Exit.isFailure(exit))
				throw new Error("Failed cleanup reported publication success.");
			expect(exit.cause.reasons).toHaveLength(1);
			expect(exit.cause.reasons.find(Cause.isFailReason)?.error).toBe(failure);
			expect(yield* f.fs.readFile(f.manifest)).toEqual(
				yield* f.fs.readFile(f.path.join(f.input, "pack.json")),
			);
			expect(attempts).toHaveLength(1);
			const temporary = attempts[0];
			if (temporary === undefined) throw new Error("Missing staging cleanup attempt.");
			expect(f.path.dirname(temporary)).toBe(f.props.outputDirectory);
			expect(f.path.basename(temporary).startsWith(".pending-pack-")).toBe(true);
			expect(yield* f.fs.exists(temporary)).toBe(true);
		}).pipe(Effect.provide(NodeServices.layer)),
);

it.effect(
	"joins interrupted staging cleanup and retains complete publication and cleanup Causes",
	() =>
		Effect.gen(function* () {
			const f = yield* createFixtureFx();
			const publicationFailure = PlatformError.systemError({
				_tag: "PermissionDenied",
				module: "FileSystem",
				method: "rename",
			});
			const cleanupFailure = PlatformError.systemError({
				_tag: "PermissionDenied",
				module: "FileSystem",
				method: "remove",
			});
			const publicationDefect = new Error("Publication defect.");
			const cleanupDefect = new Error("Staging cleanup defect.");
			const publicationCause = Cause.combine(
				Cause.fail(publicationFailure),
				Cause.die(publicationDefect),
			);
			const cleanupCause = Cause.combine(
				Cause.combine(Cause.fail(cleanupFailure), Cause.die(cleanupDefect)),
				Cause.interrupt(819),
			);
			const entered = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			const attempts: string[] = [];
			yield* f.fs.makeDirectory(f.path.dirname(f.manifest), {
				recursive: true,
			});
			yield* f.fs.writeFileString(f.manifest, "previous publication");
			const fiber = yield* Effect.forkChild(
				writeHostedPackFx(f.props).pipe(
					Effect.provideService(FileSystem.FileSystem, {
						...f.fs,
						rename: (source, target) =>
							target === f.manifest
								? Effect.failCause(publicationCause)
								: f.fs.rename(source, target),
						remove: (target) =>
							Effect.sync(() => attempts.push(target)).pipe(
								Effect.andThen(Deferred.succeed(entered, undefined)),
								Effect.andThen(Deferred.await(release)),
								Effect.andThen(Effect.failCause(cleanupCause)),
							),
					}),
				),
			);
			try {
				yield* Deferred.await(entered);
				const cancelling = yield* Effect.forkChild(Fiber.interruptAs(fiber, 820));
				yield* Effect.promise(() => setImmediate());
				expect(fiber.pollUnsafe()).toBeUndefined();
				expect(cancelling.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(cancelling);
				const exit = yield* Fiber.await(fiber);
				if (!Exit.isFailure(exit)) throw new Error("Failed publication reported success.");
				const failures = exit.cause.reasons.filter(Cause.isFailReason);
				expect(failures).toHaveLength(2);
				expect(failures[0]?.error).toBe(publicationFailure);
				expect(failures[1]?.error).toBe(cleanupFailure);
				const defects = exit.cause.reasons.filter(Cause.isDieReason);
				expect(defects).toHaveLength(2);
				expect(defects[0]?.defect).toBe(publicationDefect);
				expect(defects[1]?.defect).toBe(cleanupDefect);
				const interrupts = exit.cause.reasons.filter(Cause.isInterruptReason);
				expect(interrupts.some(({ fiberId }) => fiberId === 819)).toBe(true);
				expect(interrupts.some(({ fiberId }) => fiberId === 820)).toBe(true);
				expect(yield* f.fs.readFileString(f.manifest)).toBe("previous publication");
				expect(attempts).toHaveLength(1);
			} finally {
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.await(fiber);
			}
		}).pipe(Effect.provide(NodeServices.layer)),
);
